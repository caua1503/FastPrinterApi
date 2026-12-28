#!/bin/bash
set -euo pipefail

# Function for logging
log() {
    echo "[$(date +'%Y-%m-%d %H:%M:%S')] $1"
}

# Execute migrations for the main database
log "Executing migrations for the main database..."
uv run --no-dev alembic -c alembic.ini upgrade head

# Initialize database
log "Initializing database..."
if [ "${INIT_DB_LANG:-en}" = "pt" ]; then
    uv run --no-dev python init_db.py -p
else
    uv run --no-dev python init_db.py
fi

# Start FastAPI server
log "Starting FastAPI server..."
exec uv run --no-dev uvicorn app.main:app --host 0.0.0.0 --port 8000