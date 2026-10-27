"""GitHub runner: upload this build and wait for the fixed EC2 deployment document."""

import argparse
import hashlib
import json
from pathlib import Path
import sys
import time

import boto3

BUCKET = 'aurus-portal-deploy-695019458790-eu-west-2'
INSTANCE = 'i-064c5f1398e6894a1'


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('archive', type=Path)
    parser.add_argument('commit')
    parser.add_argument('run')
    args = parser.parse_args()
    session = boto3.Session(region_name='eu-west-2')
    if session.client('sts').get_caller_identity()['Account'] != '695019458790':
        raise RuntimeError('Unexpected AWS account.')
    key = f'releases/{args.commit}/{args.run}.tar.gz'
    session.client('s3').upload_file(str(args.archive), BUCKET, key,
        ExtraArgs={'ServerSideEncryption': 'AES256'})
    ssm = session.client('ssm')
    command = ssm.send_command(InstanceIds=[INSTANCE], DocumentName='Aurus-DeployPortal',
        TimeoutSeconds=180, Parameters={'Commit': [args.commit], 'ArtifactKey': [key],
            'Digest': [hashlib.sha256(args.archive.read_bytes()).hexdigest()]})['Command']['CommandId']
    print('Deployment command:', command, flush=True)
    deadline = time.monotonic() + 1250
    while time.monotonic() < deadline:
        try:
            invocation = ssm.get_command_invocation(CommandId=command, InstanceId=INSTANCE)
        except ssm.exceptions.InvocationDoesNotExist:
            time.sleep(5)
            continue
        status = invocation['Status']
        if status in ('Pending', 'InProgress', 'Delayed'):
            time.sleep(10)
            continue
        print(invocation.get('StandardOutputContent', ''))
        if status != 'Success':
            print(invocation.get('StandardErrorContent', ''), file=sys.stderr)
            raise RuntimeError('EC2 deployment status: ' + status)
        print(json.dumps({'commit': args.commit, 'instance': INSTANCE, 'status': status}))
        return 0
    raise TimeoutError('Deployment is still running; inspect the printed SSM command before retrying.')


if __name__ == '__main__':
    sys.exit(main())
