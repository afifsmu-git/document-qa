# AWS demo deployment

This runbook deploys the approved single-instance demo. CircleCI passed the verify workflow on main at ac38ba0. Install the release from an archive of a verified commit in the private GitHub repository.

## 1. Confirm Free Plan and launch EC2

- Sign in to the [AWS console](https://console.aws.amazon.com/) and confirm the Free Plan, available starting credit, and expiration date before creating resources. Enable MFA. The target is about 40 days online with up to US$100 in credits. Stop before the available credit is exhausted. See the [hosting budget](requirements.md#hosting-and-aws-plan).
- Select **US East (Ohio)**. In **EC2 → Instances → Launch instances**, use an eligible Ubuntu Server 24.04 LTS x86_64 AMI, **m7i-flex.large**, and a **20 GiB gp3** root disk with deletion on termination. Assign one public IPv4 address. Keep this instance running across the demo window so the public address remains stable.
- Create or select an SSH key pair. Keep the private key locally. In the security group, permit TCP 22 from your current IP only and TCP 80 and 443 from the internet. Leave the API and Ollama ports out of the inbound rules.
- Wait for the instance status checks. Record its public IPv4, instance ID, credit balance, and target shutdown date. Use the public IPv4 as the TLS identity and Atlas access-list address.
- Sources [AWS Free Tier](https://aws.amazon.com/free/) and [EC2 eligibility](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-free-tier-usage.html).

## 2. Configure Atlas and transfer the release

- In MongoDB Atlas, create a **Free** deployment on AWS in Ohio. Under **Database Access**, create a database user with read/write access to the app database, project_qa. Under **Network Access**, add the EC2 public IPv4 as a single-host entry.
- From the cluster's **Connect → Drivers** dialog, copy the Node.js connection string. Fill in the database user's password, percent-encoding reserved URI characters. Enter the finished value directly into the server environment file in step 3.
- From the local checkout, export the reviewed commit with Git and copy the archive over SSH. Use the SSH key already saved locally.

```powershell
$commit = git rev-parse HEAD
$archive = Join-Path $env:TEMP "document-qa-$($commit.Substring(0, 7)).tar.gz"
git archive --format=tar.gz --output="$archive" $commit
scp -i "<local-key-path>" "$archive" "ubuntu@<public-ip>:~/document-qa.tar.gz"
```

- Keep the archive on the instance. The instance can build the app with public npm packages. Sources [Atlas connections](https://www.mongodb.com/docs/atlas/connect-to-database-deployment/) and [Atlas database users](https://www.mongodb.com/docs/atlas/tutorial/create-mongodb-user-for-cluster/).

## 3. Install and start the app

On EC2, install Nginx, Apache's htpasswd utility, Ubuntu's snapd, and Node.js 24 x64. Use the [Node.js downloads](https://nodejs.org/en/download) and verify the Linux x64 tarball against its published SHA-256 checksum. Install the Node distribution so node is available at /usr/local/bin/node and npm is on PATH. Install Ollama using its [Linux instructions](https://docs.ollama.com/linux).

```bash
sudo apt-get update
sudo apt-get install -y nginx apache2-utils snapd zstd
mkdir -p ~/document-qa-release
tar -xzf ~/document-qa.tar.gz -C ~/document-qa-release
cd ~/document-qa-release
node --version
npm ci
npm run build
npm prune --omit=dev
sudo useradd --system --no-create-home --shell /usr/sbin/nologin document-qa
sudo install -d -m 0755 /opt/document-qa
sudo cp -a . /opt/document-qa/
sudo chown -R root:root /opt/document-qa

sudo install -d -m 0750 /etc/document-qa
sudo install -m 0600 deploy/aws/server.env.example /etc/document-qa/server.env
sudoedit /etc/document-qa/server.env

sudo install -d /etc/systemd/system/ollama.service.d
sudo install -m 0644 deploy/aws/ollama-loopback.conf /etc/systemd/system/ollama.service.d/document-qa.conf
sudo install -m 0644 deploy/aws/document-qa-*.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable ollama
sudo systemctl restart ollama
ollama pull qwen3:4b-instruct-2507-q4_K_M
sudo systemctl enable --now document-qa-api document-qa-worker
curl --fail --retry 8 --retry-connrefused http://127.0.0.1:3000/api/health
```

## 4. Enable HTTPS and reviewer access

Use Certbot **5.4 or later** with webroot mode to request a public-IP certificate. Its short lifetime requires automated renewal. The HTTP site serves only the ACME challenge until TLS is installed. Create a shared reviewer password when htpasswd prompts for it. [Let's Encrypt IP certificate instructions](https://letsencrypt.org/2026/03/11/shorter-certs-certbot)

```bash
cd ~/document-qa-release
PUBLIC_IP='<EC2 public IPv4>'
ACME_EMAIL='<email for certificate notices>'

sudo snap install --classic certbot
sudo /snap/bin/certbot --version
sudo install -d -m 0755 /var/www/document-qa-acme
sudo install -m 0644 deploy/aws/nginx-acme.conf /etc/nginx/sites-available/document-qa
sudo unlink /etc/nginx/sites-enabled/default
sudo ln -s /etc/nginx/sites-available/document-qa /etc/nginx/sites-enabled/document-qa
sudo nginx -t && sudo systemctl reload nginx
sudo /snap/bin/certbot certonly --webroot --webroot-path /var/www/document-qa-acme \
  --preferred-profile shortlived --ip-address "$PUBLIC_IP" --cert-name "$PUBLIC_IP" \
  --agree-tos --non-interactive --email "$ACME_EMAIL"

sudo htpasswd -cB /etc/nginx/document-qa.htpasswd reviewer
sudo chown root:www-data /etc/nginx/document-qa.htpasswd
sudo chmod 0640 /etc/nginx/document-qa.htpasswd
sed "s/__DEMO_IPV4__/$PUBLIC_IP/g" deploy/aws/nginx-https.conf.template \
  | sudo tee /etc/nginx/sites-available/document-qa >/dev/null
sudo nginx -t && sudo systemctl reload nginx
sudo install -m 0755 deploy/aws/reload-nginx.sh /etc/letsencrypt/renewal-hooks/deploy/reload-document-qa-nginx
sudo /snap/bin/certbot renew --dry-run --run-deploy-hooks
systemctl list-timers snap.certbot.renew.timer
```

## 5. Verify and hand off

- From outside EC2, check that the HTTPS app requires login and the browser trusts the IP certificate. Confirm the HTTP redirect and authenticated API health. Check that ports 3000 and 11434 bind only to loopback.
- Upload the PDF and TXT fixtures, wait for ready, and use the [sample questions](../README.md#sample-documents-and-expected-answers). Inspect the cited excerpts, refresh the chat, and verify that deletion makes its source unavailable.
- Record the live URL, measured answer latency, passing CircleCI job, and a short walkthrough. Share the demo password separately from the URL.
- Review AWS credit usage during the demo and terminate before the credit runs out. Confirm removal of the root disk, revoke the Atlas IP rule and database user, and update the README with the recording when the live link closes.
