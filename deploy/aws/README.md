# Moving the Talentera backend from Render to AWS ECS

The database (MongoDB Atlas), Google Cloud Storage and the Amplify frontend stay where they are. Only the API server moves.
Users notice nothing until step 7. Until then Render keeps serving the site.

Examples use region `ap-south-1` and the address `api.talentera.in`. Run the commands in AWS CloudShell, in that region.

## Set up AWS

**1. Certificate.** AWS Certificate Manager > Request > public certificate for `api.talentera.in` > DNS validation.
Add the CNAME it shows at your DNS provider and wait for "Issued". Copy the certificate ARN.

**2. Create the stack.** In CloudShell: Actions > Upload file > `backend-stack.yml`, then:

```bash
aws cloudformation deploy --stack-name talentera-backend --template-file backend-stack.yml \
  --capabilities CAPABILITY_IAM --parameter-overrides CertificateArn=PASTE_CERTIFICATE_ARN

aws cloudformation describe-stacks --stack-name talentera-backend --query "Stacks[0].Outputs" --output table
```

If this AWS account already deploys another project from GitHub (IAM > Identity providers lists
`token.actions.githubusercontent.com`), also add `ExistingGitHubOidcProviderArn=PASTE_PROVIDER_ARN`.

**3. Environment variables.** Copy all variables from the **live Render service** (Environment tab), not from your local
`.env`: a different `JWT_SECRET`, `ENCRYPTION_KEY` or `AADHAAR_HASH_PEPPER` logs everyone out or makes saved data unreadable.
Secrets Manager > `talentera/backend-env` > Retrieve > Edit > **Plaintext** > replace everything with the `KEY=value` lines.

- If Render uses a key *file* for Google (`GCP_KEY_FILE`), it does not exist on AWS. Set `GCP_CLIENT_EMAIL` and `GCP_PRIVATE_KEY` instead.
- `DEMO_LOGIN=false` must be there. Without it, anyone can open every dashboard, staff included, with no password.
- `PORT`, `NODE_ENV`, `TRUST_PROXY` and `RUN_SCHEDULERS` are set by the stack and ignored here.

**4. Allow AWS in.** MongoDB Atlas > Network Access: ECS has no fixed address by default, so it works only if `0.0.0.0/0` is
allowed. If Atlas, Cashfree, MSG91 or Brevo is limited to certain IPs, get one fixed address and whitelist the `OutboundIp` output:
`... deploy ... --parameter-overrides StaticOutboundIp=true` (adds a NAT gateway, which costs extra every month).

## First start

**5. Deploy the code.** GitHub > Settings > Secrets and variables > Actions > **Variables**:
`AWS_DEPLOY_ROLE_ARN` = the `GitHubDeployRoleArn` output (and `AWS_REGION` if not `ap-south-1`).
Then Actions > "Deploy backend to AWS ECS" > Run workflow. When it is green, start the server:

```bash
aws cloudformation deploy --stack-name talentera-backend --template-file backend-stack.yml \
  --capabilities CAPABILITY_IAM --parameter-overrides DesiredCount=1
```

**6. Address and check.** DNS: CNAME `api` -> the `LoadBalancerDns` output. Then open https://api.talentera.in/api/health.
It must say `"db":"up"` and `"storage":"gcp"`. If not, read the log: `aws logs tail /ecs/talentera-backend --since 15m`

Copy the files that live on Render's disk (skips what is already copied, does not change the database):

```bash
TASK=$(aws ecs list-tasks --cluster talentera --service-name talentera-backend --query "taskArns[0]" --output text)
aws ecs execute-command --cluster talentera --task $TASK --container backend --interactive \
  --command "node scripts/copyUploads.js https://talentera-1.onrender.com"
```

Files listed as "missing" with HTTP 404 were already lost on Render. If it notes records with the full Render address, fix those before step 9.

## Switch over (quiet hour, in this order)

**7. Site traffic.** Amplify > the app:
- Hosting > Rewrites and redirects: change `https://talentera-1.onrender.com` to `https://api.talentera.in` in the `/api/<*>` and `/uploads/<*>` rules. Some academy pages always use these rules, so do not remove them.
- Environment variables: `VITE_API_BASE_URL=https://api.talentera.in/api`, then redeploy the frontend.

**8. Everything else that points to Render.**
- **Vapi** dashboard > the interview assistant > Model > Custom LLM URL: `https://api.talentera.in/api/vapi/llm`. If missed, AI mock interviews stop when Render is turned off.
- Reminder jobs. Render: set `RUN_SCHEDULERS=false` and let it restart. **Then** AWS: `... deploy ... --parameter-overrides RunSchedulers=true`. Never both on.
- Zoom, Cashfree, Message Central, MSG91: change any webhook or redirect address that uses the Render URL.
- In the code: `frontend/vercel.json` and the default in `backend/scripts/setupVapiAssistant.js`.

Test: candidate, company, academy and staff login with OTP, a resume upload, a video upload, an AI mock interview, a live certificate check.

**9. Turn Render off.** Run the copy command from step 6 once more. Keep Render running for about a week, then suspend it.

**To go back** at any point before step 9: undo step 7, the Vapi URL and the reminder setting. Both servers use the same
database, so records are safe; only files saved on the AWS disk (not Google Cloud) would be missing on Render.

## Day to day

- Push to `main` with changes in `backend/` = tests, build, deploy with no downtime. A version that does not start is rolled back automatically.
- Roll back by hand: Actions > the workflow > Run workflow > `rollback_to` = commit SHA of an earlier deploy.
- Changed the secret? Run the workflow again; the server reads it only at start.
- Keep `DesiredCount` at 1. Live certificate / Aadhaar checks and password-reset codes are kept in memory, so two servers would break them. For more load raise `Cpu` / `Memory`.
