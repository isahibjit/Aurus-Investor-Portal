"""Root-owned EC2 release installer invoked only by the fixed SSM document."""

import argparse
import fcntl
import hashlib
import json
import os
import pwd
from pathlib import Path, PurePosixPath
import re
import shutil
import subprocess
import sys
import tarfile
import time
import urllib.error
import urllib.request

import boto3

ROOT = Path('/home/ubuntu/aurus-releases')
STATE = Path('/var/lib/aurus-deploy')
REPOSITORY = Path('/home/ubuntu/projects/Aurus-Investor-Portal')
WEB = Path('/var/www/aurus')
WEB_RELEASES = Path('/var/www/aurus-releases')
BUCKET = 'aurus-portal-deploy-695019458790-eu-west-2'


def run(arguments, *, cwd=None, capture=False, output=None):
    return subprocess.run(arguments, cwd=cwd, check=True, text=not output,
        stdout=output if output else (subprocess.PIPE if capture else None)).stdout


def ubuntu(arguments, *, cwd=None, capture=False):
    return run(['runuser', '-u', 'ubuntu', '--', 'env', 'HOME=/home/ubuntu',
                'PM2_HOME=/home/ubuntu/.pm2', *arguments], cwd=cwd, capture=capture)


def request(url):
    try:
        with urllib.request.urlopen(url, timeout=10) as response:
            return response.status, response.read()
    except urllib.error.HTTPError as error:
        try:
            return error.code, error.read()
        finally:
            error.close()


def wait_api():
    for _ in range(60):
        try:
            if request('http://127.0.0.1:3000/api/v1/')[0] == 200 and request(
                    'http://127.0.0.1:3000/api/v1/users/me')[0] == 401:
                return
        except (OSError, urllib.error.URLError):
            pass
        time.sleep(2)
    raise RuntimeError('API did not become healthy.')


def switch_web(target):
    temporary = WEB.with_name('aurus-next')
    if temporary.is_symlink():
        temporary.unlink()
    elif temporary.exists():
        raise RuntimeError('Unexpected file at the web symlink staging path.')
    temporary.symlink_to(target, target_is_directory=True)
    temporary.replace(WEB)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('commit')
    parser.add_argument('key')
    parser.add_argument('digest')
    args = parser.parse_args()
    if not re.fullmatch('[a-f0-9]{40}', args.commit) or not re.fullmatch('[a-f0-9]{64}', args.digest):
        raise ValueError('Invalid release identifiers.')
    if not re.fullmatch(f'releases/{args.commit}/[0-9]+-[0-9]+\\.tar\\.gz', args.key):
        raise ValueError('Invalid deployment object path.')
    STATE.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (STATE / 'deployment.lock').open('w') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        deploy(args)
    return 0


def deploy(args):
    ROOT.mkdir(mode=0o755, exist_ok=True)
    release = ROOT / args.commit
    current_file = STATE / 'current.json'
    current = json.loads(current_file.read_text()) if current_file.exists() else {}
    if current.get('commit') == args.commit:
        wait_api()
        print('Release is already active:', args.commit)
        return
    if release.exists():
        raise RuntimeError('Release directory already exists; inspect it before retrying.')
    if shutil.disk_usage(ROOT).free < 1600 * 1024 * 1024:
        raise RuntimeError('At least 1.6 GiB free space is required before preparing a release.')
    archive = STATE / 'incoming.tar.gz'
    session = boto3.Session(region_name='eu-west-2')
    session.client('s3').download_file(BUCKET, args.key, str(archive))
    if hashlib.sha256(archive.read_bytes()).hexdigest() != args.digest:
        raise RuntimeError('Deployment archive checksum mismatch.')
    activated = False
    try:
        with tarfile.open(archive) as package:
            for member in package.getmembers():
                path = PurePosixPath(member.name)
                if (path.is_absolute() or '..' in path.parts or
                    not (member.isfile() or member.isdir()) or
                    any(part == '.git' or part == '.env' or
                        (part.startswith('.env.') and part != '.env.example') for part in path.parts)):
                    raise RuntimeError('Unsafe deployment archive entry.')
            package.extractall(release, filter='data')
        for required in ('apps/api/dist/main.js', 'apps/web/dist/index.html', 'packages/shared/dist/index.js'):
            if not (release / required).is_file():
                raise RuntimeError('Missing build artifact: ' + required)
        account = pwd.getpwnam('ubuntu')
        for directory, folders, files in os.walk(release):
            os.chown(directory, account.pw_uid, account.pw_gid)
            for name in files:
                os.chown(Path(directory) / name, account.pw_uid, account.pw_gid)
        environment = REPOSITORY / 'apps/api/.env'
        if not environment.is_file():
            raise RuntimeError('Existing production environment is unavailable.')
        (release / 'apps/api/.env').symlink_to(environment)
        ubuntu(['npm', 'ci', '--include=optional', '--no-audit', '--no-fund'], cwd=release)
        ubuntu(['npx', '--no-install', 'prisma', 'generate', '--schema=prisma/schema.prisma'],
               cwd=release / 'apps/api')
        backups = STATE / 'database-backups'
        backups.mkdir(mode=0o700, exist_ok=True)
        with (backups / (args.commit + '.dump')).open('wb') as backup:
            os.chmod(backup.name, 0o600)
            run(['docker', 'exec', 'aurus-postgres', 'pg_dump', '-U', 'aurus', '-d', 'aurus', '-Fc'], output=backup)
        ubuntu(['npx', '--no-install', 'prisma', 'migrate', 'deploy',
                '--schema=prisma/schema.prisma'], cwd=release / 'apps/api')
        WEB_RELEASES.mkdir(mode=0o755, exist_ok=True)
        frontend = WEB_RELEASES / args.commit
        shutil.copytree(release / 'apps/web/dist', frontend)
        for directory, folders, files in os.walk(frontend):
            os.chmod(directory, 0o755)
            for name in files:
                os.chmod(Path(directory) / name, 0o644)
        processes = json.loads(ubuntu(['pm2', 'jlist'], capture=True))
        process = next(item for item in processes if item['name'] == 'aurus-api')['pm2_env']
        previous_config = {'apps': [{'name': 'aurus-api',
            'script': str(Path(process['pm_cwd']) / 'dist/main.js'),
            'cwd': process['pm_cwd'], 'interpreter': '/usr/bin/node', 'env': {'NODE_ENV': 'production'}}]}
        previous_web = WEB.resolve()
        if not WEB.is_symlink():
            previous_web = WEB.with_name('aurus-before-github-20261027')
            if previous_web.exists():
                raise RuntimeError('Unexpected pre-existing frontend backup directory.')
            WEB.rename(previous_web)
            WEB.symlink_to(previous_web, target_is_directory=True)
        config = {'apps': [{'name': 'aurus-api', 'script': str(release / 'apps/api/dist/main.js'),
            'cwd': str(release / 'apps/api'), 'interpreter': '/usr/bin/node',
            'kill_timeout': 15000, 'env': {'NODE_ENV': 'production'}}]}
        configuration = Path('/home/ubuntu/.aurus-deploy.config.json')
        configuration.write_text(json.dumps(config))
        os.chown(configuration, account.pw_uid, account.pw_gid)
        os.chmod(configuration, 0o600)
        try:
            ubuntu(['pm2', 'delete', 'aurus-api'])
            activated = True
            ubuntu(['pm2', 'start', str(configuration)])
            wait_api()
            switch_web(frontend)
            for host in ('portal.aurusic.com', 'www.portal.aurusic.com'):
                status, body = request('https://' + host + '/release.json')
                if status != 200 or json.loads(body)['commit'] != args.commit:
                    raise RuntimeError('Public release verification failed for ' + host)
            ubuntu(['pm2', 'save'])
        except Exception:
            switch_web(previous_web)
            configuration.write_text(json.dumps(previous_config))
            subprocess.run(['runuser', '-u', 'ubuntu', '--', 'env', 'PM2_HOME=/home/ubuntu/.pm2',
                            'pm2', 'delete', 'aurus-api'], check=False)
            ubuntu(['pm2', 'start', str(configuration)])
            wait_api()
            ubuntu(['pm2', 'save'])
            raise
        record = {'commit': args.commit, 'release': str(release), 'previous_config': previous_config,
                  'previous_web': str(previous_web), 'deployed_utc': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())}
        current_file.write_text(json.dumps(record, indent=2) + '\n')
        archive.unlink()
        # Only remove managed inactive release directories, retaining the previous application.
        keep = {release.resolve(), Path(process['pm_cwd']).resolve().parent.parent}
        for old in ROOT.iterdir():
            if re.fullmatch('[a-f0-9]{40}', old.name) and old.is_dir() and not old.is_symlink() and old.resolve() not in keep:
                shutil.rmtree(old)
        for old in WEB_RELEASES.iterdir():
            if (re.fullmatch('[a-f0-9]{40}', old.name) and old.is_dir() and not old.is_symlink()
                    and old.resolve() not in {frontend.resolve(), previous_web.resolve()}):
                shutil.rmtree(old)
        for old in sorted(backups.glob('*.dump'), key=lambda path: path.stat().st_mtime, reverse=True)[3:]:
            old.unlink()
        print(json.dumps({'status': 'deployed', 'commit': args.commit, 'previous_application_retained': True}))
    except Exception:
        if not activated and release.exists() and release.parent == ROOT:
            shutil.rmtree(release)
        raise


if __name__ == '__main__':
    sys.exit(main())
