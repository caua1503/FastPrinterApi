# Deploy em Produção (Docker Compose + Nginx)

O `compose.yaml` na raiz sobe `postgres`, `redis`, `fastprinterapi_app`, `fastprinterapi_scheduler` e `nginx`.
Apenas o `nginx` expõe porta no host (`${APP_PORT:-8088}:80`).

Para desenvolvimento local do backend, continue usando `backend/compose.yaml`.

## 1. Preparar `.env`

```bash
python3 backend/create_env.py --prod --admin "<SENHA_INICIAL>" -v CORS_ORIGINS=http://<IP-DO-SERVIDOR>:8088
```

Gera `.env` na raiz com `SECRET_KEY` e `POSTGRES_PASSWORD` aleatórios (omita `--admin` com `-n` para gerar também senha aleatória do `fastprinter_admin`). Troca de senha obrigatória no primeiro login.

## 2. Liberar porta `8088` no firewall (se aplicável)

```bash
# Ubuntu/Debian (ufw)
sudo ufw allow 8088/tcp

# RHEL/CentOS (firewalld)
sudo firewall-cmd --permanent --add-port=8088/tcp && sudo firewall-cmd --reload
```

## 3. Subir a stack

```bash
docker compose up -d --build
```

Acesso: `http://<IP-DO-SERVIDOR>:8088`

## 4. Verificar saúde e logs

```bash
docker compose ps
docker compose logs -f fastprinterapi_app fastprinterapi_scheduler nginx
```

## 5. Backup do PostgreSQL

```bash
set -a; source .env; set +a
docker compose exec -T postgres pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB" > backup_$(date +%F_%H%M).sql
```
