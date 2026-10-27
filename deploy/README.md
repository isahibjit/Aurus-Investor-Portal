# Production deployment

Private repository: https://github.com/isahibjit/Aurus-Investor-Portal

Push to `main` to build, run all API tests, package the release and deploy to EC2 `i-064c5f1398e6894a1` in `eu-west-2`, account `695019458790`. Pull requests and `develop` run build/tests without production access. The workflow can also be run manually on `main`.

The deploy job uses GitHub OIDC and short-lived credentials for `AurusPortalGitHubDeploy`. Trust is restricted to this exact repository's `main` branch, including GitHub's immutable owner/repository IDs (`164708368` / `1435479799`). It can upload only deployment packages and invoke the fixed `Aurus-DeployPortal` Systems Manager document on this EC2 instance. No personal PEM file or permanent AWS access key is stored in GitHub. Existing SSH access remains available at `ubuntu@3.11.227.225`.

`provision_github_deploy.py` creates the private encrypted artifact bucket, IAM roles/profile, OIDC provider and SSM document using the locally configured destination AWS profile. It refuses a different account and does not replace an unrelated instance profile. The EC2 agent and the root-owned deployment program must be installed separately before the first workflow run.

`run_deployment.py` uploads the CI-built package, submits the fixed SSM document and waits for completion. The installed `/usr/local/lib/aurus/deploy.py` checks the archive SHA-256 and safe paths, prepares an isolated release under `/home/ubuntu/aurus-releases`, installs locked dependencies and generates Prisma. It uses the existing production environment through a symlink; secrets are never packaged. It takes a private database backup, applies committed Prisma migrations, restarts the API with PM2, checks API readiness and protected-route authentication, switches the frontend symlink, and verifies the public commit marker on both portal hostnames. Failed activation restores the previous application and frontend. Database migrations are not automatically reversed; restoration requires a deliberate database recovery procedure using the retained backup.

The current release receipt is `/var/lib/aurus-deploy/current.json`. Public frontend releases are copied to `/var/www/aurus-releases` with read-only static files for Nginx; the Ubuntu home directory stays private. The previous application release and three database backups are retained. Deployment archives in S3 expire after 30 days, and GitHub build artifacts after three days. The initial pre-pipeline frontend is retained at `/var/www/aurus-before-github-20261027`. The fixed deployer itself is root-owned and is not automatically replaced from a pushed application release; changes to it need installation over verified administrative access.

The stable server Git checkout is `/home/ubuntu/projects/Aurus-Investor-Portal`. Its origin belongs to `isahibjit`; fetching uses a dedicated read-only repository deploy key that stays on EC2. Runtime releases are independently versioned, so the stable checkout is not the active release path after deployment. Its ignored `apps/api/.env` remains the environment source.

Push only `main` to the new repository. The prior history is preserved on local/server legacy branches, while the new repository starts from a clean source snapshot because historical commits contained credential-looking values. Do not push those legacy branches or tags without a separate history audit. Migration backups and private operational artifacts are stored outside this repository.

The workflow uses the existing npm workspaces, lockfile, shared build, API test suite, Prisma migrations, Nginx and PM2. The CI test expectation was updated to the existing onboarding email subject; application email behavior was unchanged.

OIDC reference: [GitHub's AWS OIDC guide](https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-aws).
