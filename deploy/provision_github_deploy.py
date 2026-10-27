"""Provision the repository-scoped production deployment connection once."""

import json
import sys
import time

import boto3

ACCOUNT = '695019458790'
REGION = 'eu-west-2'
INSTANCE = 'i-064c5f1398e6894a1'
REPOSITORY = 'isahibjit/Aurus-Investor-Portal'
# Read from GitHub's OIDC customization endpoint for this newly created repository.
OIDC_SUBJECT = 'repo:isahibjit@164708368/Aurus-Investor-Portal@1435479799:ref:refs/heads/main'
BUCKET = 'aurus-portal-deploy-695019458790-eu-west-2'
DOCUMENT = 'Aurus-DeployPortal'


def main():
    session = boto3.Session(profile_name='destination', region_name=REGION)
    if session.client('sts').get_caller_identity()['Account'] != ACCOUNT:
        raise RuntimeError('Unexpected AWS account.')
    iam, s3, ec2, ssm = (session.client(service) for service in ('iam', 's3', 'ec2', 'ssm'))
    try:
        s3.create_bucket(Bucket=BUCKET, CreateBucketConfiguration={'LocationConstraint': REGION})
    except s3.exceptions.BucketAlreadyOwnedByYou:
        pass
    s3.put_public_access_block(Bucket=BUCKET, PublicAccessBlockConfiguration={
        'BlockPublicAcls': True, 'IgnorePublicAcls': True,
        'BlockPublicPolicy': True, 'RestrictPublicBuckets': True})
    s3.put_bucket_encryption(Bucket=BUCKET, ServerSideEncryptionConfiguration={
        'Rules': [{'ApplyServerSideEncryptionByDefault': {'SSEAlgorithm': 'AES256'}}]})
    s3.put_bucket_versioning(Bucket=BUCKET, VersioningConfiguration={'Status': 'Enabled'})
    s3.put_bucket_lifecycle_configuration(Bucket=BUCKET, LifecycleConfiguration={'Rules': [{
        'ID': 'ExpireDeploymentPackages', 'Status': 'Enabled', 'Filter': {'Prefix': 'releases/'},
        'Expiration': {'Days': 30}, 'NoncurrentVersionExpiration': {'NoncurrentDays': 7},
        'AbortIncompleteMultipartUpload': {'DaysAfterInitiation': 1}}]})
    s3.put_bucket_policy(Bucket=BUCKET, Policy=json.dumps({'Version': '2012-10-17', 'Statement': [{
        'Effect': 'Deny', 'Principal': '*', 'Action': 's3:*',
        'Resource': [f'arn:aws:s3:::{BUCKET}', f'arn:aws:s3:::{BUCKET}/*'],
        'Condition': {'Bool': {'aws:SecureTransport': 'false'}}}]}))
    provider = f'arn:aws:iam::{ACCOUNT}:oidc-provider/token.actions.githubusercontent.com'
    providers = iam.list_open_id_connect_providers()['OpenIDConnectProviderList']
    if not any(item['Arn'] == provider for item in providers):
        iam.create_open_id_connect_provider(Url='https://token.actions.githubusercontent.com',
                                           ClientIDList=['sts.amazonaws.com'])
    trust = {'Version': '2012-10-17', 'Statement': [{'Effect': 'Allow',
        'Principal': {'Federated': provider}, 'Action': 'sts:AssumeRoleWithWebIdentity',
        'Condition': {'StringEquals': {'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
            'token.actions.githubusercontent.com:sub': OIDC_SUBJECT}}}]}
    role_name = 'AurusPortalGitHubDeploy'
    try:
        iam.create_role(RoleName=role_name, AssumeRolePolicyDocument=json.dumps(trust),
                        Description='Deploy this repository main branch to the Aurus production instance.')
    except iam.exceptions.EntityAlreadyExistsException:
        iam.update_assume_role_policy(RoleName=role_name, PolicyDocument=json.dumps(trust))
    policy = {'Version': '2012-10-17', 'Statement': [
        {'Effect': 'Allow', 'Action': ['s3:PutObject', 's3:AbortMultipartUpload'],
         'Resource': f'arn:aws:s3:::{BUCKET}/releases/*'},
        {'Effect': 'Allow', 'Action': 'ssm:SendCommand', 'Resource': [
            f'arn:aws:ssm:{REGION}:{ACCOUNT}:document/{DOCUMENT}',
            f'arn:aws:ec2:{REGION}:{ACCOUNT}:instance/{INSTANCE}']},
        {'Effect': 'Allow', 'Action': 'ssm:GetCommandInvocation', 'Resource': '*'}]}
    iam.put_role_policy(RoleName=role_name, PolicyName='AurusProductionDeployment', PolicyDocument=json.dumps(policy))
    instance_role = 'AurusPortalDeployInstance'
    try:
        iam.create_role(RoleName=instance_role, AssumeRolePolicyDocument=json.dumps({
            'Version': '2012-10-17', 'Statement': [{'Effect': 'Allow',
                'Principal': {'Service': 'ec2.amazonaws.com'}, 'Action': 'sts:AssumeRole'}]}))
    except iam.exceptions.EntityAlreadyExistsException:
        pass
    iam.attach_role_policy(RoleName=instance_role,
        PolicyArn='arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore')
    iam.put_role_policy(RoleName=instance_role, PolicyName='ReadAurusDeploymentPackages',
        PolicyDocument=json.dumps({'Version': '2012-10-17', 'Statement': [{
            'Effect': 'Allow', 'Action': 's3:GetObject', 'Resource': f'arn:aws:s3:::{BUCKET}/releases/*'}]}))
    try:
        iam.create_instance_profile(InstanceProfileName=instance_role)
    except iam.exceptions.EntityAlreadyExistsException:
        pass
    profile = iam.get_instance_profile(InstanceProfileName=instance_role)['InstanceProfile']
    if not profile['Roles']:
        iam.add_role_to_instance_profile(InstanceProfileName=instance_role, RoleName=instance_role)
        time.sleep(10)
    instance = ec2.describe_instances(InstanceIds=[INSTANCE])['Reservations'][0]['Instances'][0]
    existing = instance.get('IamInstanceProfile')
    if existing and existing['Arn'] != profile['Arn']:
        raise RuntimeError('An existing instance profile must be reviewed before replacement.')
    if not existing:
        ec2.associate_iam_instance_profile(InstanceId=INSTANCE, IamInstanceProfile={'Name': instance_role})
    document = {'schemaVersion': '2.2', 'description': 'Deploy a verified Aurus release using the installed deployer.',
        'parameters': {
            'Commit': {'type': 'String', 'allowedPattern': '^[a-f0-9]{40}$'},
            'ArtifactKey': {'type': 'String', 'allowedPattern': '^releases/[a-f0-9]{40}/[0-9]+-[0-9]+\\.tar\\.gz$'},
            'Digest': {'type': 'String', 'allowedPattern': '^[a-f0-9]{64}$'}},
        'mainSteps': [{'action': 'aws:runShellScript', 'name': 'DeployAurus', 'inputs': {
            'timeoutSeconds': '1200', 'runCommand': [
                "/opt/aurus-deployer/venv/bin/python /usr/local/lib/aurus/deploy.py '{{Commit}}' '{{ArtifactKey}}' '{{Digest}}'"]}}]}
    content = json.dumps(document)
    try:
        ssm.create_document(Name=DOCUMENT, Content=content, DocumentType='Command', DocumentFormat='JSON')
    except ssm.exceptions.DocumentAlreadyExists:
        try:
            response = ssm.update_document(Name=DOCUMENT, Content=content, DocumentVersion='$LATEST', DocumentFormat='JSON')
            ssm.update_document_default_version(Name=DOCUMENT,
                DocumentVersion=response['DocumentDescription']['DocumentVersion'])
        except ssm.exceptions.DuplicateDocumentContent:
            pass
    print(json.dumps({'repository': REPOSITORY, 'role': f'arn:aws:iam::{ACCOUNT}:role/{role_name}',
                      'bucket': BUCKET, 'instance': INSTANCE, 'document': DOCUMENT}))
    return 0


if __name__ == '__main__':
    sys.exit(main())
