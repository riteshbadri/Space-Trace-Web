# Deploying Space Trace on AWS (Simple EC2 + Docker Compose)

This guide deploys the entire Space Trace stack (**React/CesiumJS + Nginx**, **Spring Boot + Orekit**, **PostgreSQL 17**, and **Redis 7**) on a single AWS EC2 instance so anyone can open it via `http://<YOUR_EC2_PUBLIC_IP>`.

## 1. Launch an EC2 Instance
1. Open **AWS Console → EC2 → Launch instance**.
2. Choose:
   - **OS:** Ubuntu Server 24.04 LTS (64-bit x86)
   - **Instance type:** `t3.small` (minimum recommended, 2 GB RAM) or `t3.medium` (4 GB RAM, smoother builds & Starlink sync)
   - **Storage:** `20 GB` gp3
   - **Key pair:** Create or select your `.pem` key
3. **Security Group (Inbound rules):**
   - `SSH` (TCP `22`) — your IP
   - `HTTP` (TCP `80`) — `0.0.0.0/0` (so other users can access the app)
   - *(Optional later)* `HTTPS` (TCP `443`) — `0.0.0.0/0`
   - Do **not** open ports `5432`, `6379`, or `8080` publicly.

## 2. SSH into the Server & Install Docker
```bash
ssh -i your-key.pem ubuntu@<EC2_PUBLIC_IP>

sudo apt-get update
sudo apt-get install -y docker.io docker-compose-v2 git
sudo usermod -aG docker ubuntu
exit
```
SSH back in so the `docker` group takes effect:
```bash
ssh -i your-key.pem ubuntu@<EC2_PUBLIC_IP>
```

*(If using `t3.small`, add 2 GB swap so Docker builds never run out of memory:)*
```bash
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

## 3. Clone the Repo & Configure `.env`
```bash
git clone <YOUR_GITHUB_REPO_URL>
cd satellite-tracking-spring
cp .env.aws.example .env
nano .env
```
Set a strong `POSTGRES_PASSWORD` and your `GROQ_API_KEY`.

## 4. Build & Start Space Trace
```bash
docker compose -f docker-compose.aws.yml up -d --build
```
Check status & logs:
```bash
docker compose -f docker-compose.aws.yml ps
docker compose -f docker-compose.aws.yml logs -f backend
```
First startup takes ~1–2 minutes while the backend downloads initial TLE groups from CelesTrak into PostgreSQL.

## 5. Open the App
Visit **`http://<EC2_PUBLIC_IP>`** in your browser and share the link with other users.

## Useful Maintenance Commands
- **Update after pushing code:**
  ```bash
  git pull
  docker compose -f docker-compose.aws.yml up -d --build
  ```
- **Restart backend only:**
  ```bash
  docker compose -f docker-compose.aws.yml restart backend
  ```
- **Stop everything (keeps Postgres data volume):**
  ```bash
  docker compose -f docker-compose.aws.yml down
  ```
