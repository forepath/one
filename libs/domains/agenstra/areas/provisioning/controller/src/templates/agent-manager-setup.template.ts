/**
 * Part of the script for a new server that writes the files of the agent manager. It runs on servers that stay as they
 * are, so every change only reaches new ones.
 *
 * @param variables - Lines of YAML for the environment of the agent manager, already quoted
 */
export const createSetupScript = (variables: readonly string[]): string => `
# Configure agent-manager with authentication, GIT, and agent configuration
# Update docker-compose.yml with environment variables

# Generate self-signed SSL certificate for nginx (if not already generated)
if [ ! -f /opt/agent-manager/ssl/nginx-selfsigned.crt ]; then
    log "Generating self-signed SSL certificate..."
    mkdir -p /opt/agent-manager/ssl
    openssl req -x509 -nodes -days 365 -newkey rsa:2048 \\
        -keyout /opt/agent-manager/ssl/nginx-selfsigned.key \\
        -out /opt/agent-manager/ssl/nginx-selfsigned.crt \\
        -subj "/C=US/ST=State/L=City/O=Organization/CN=localhost" \\
        -addext "subjectAltName=IP:127.0.0.1,DNS:localhost" 2>/dev/null || {
        log "WARNING: Failed to generate SSL certificate, nginx will not work properly"
    }
    chmod 600 /opt/agent-manager/ssl/nginx-selfsigned.key
    chmod 644 /opt/agent-manager/ssl/nginx-selfsigned.crt
fi

# Create nginx configuration (if not already created)
if [ ! -f /opt/agent-manager/nginx.conf ]; then
    log "Creating nginx configuration..."
    cat > /opt/agent-manager/nginx.conf << 'NGINX_CONF_EOF'
events {
    worker_connections 1024;
}

http {
    upstream backend {
        server backend-agent-manager:3000;
    }

    # HTTP to HTTPS redirect
    server {
        listen 80;
        server_name _;
        return 301 https://$host$request_uri;
    }

    # HTTPS server for API + WebSocket (shared PORT)
    server {
        listen 3000 ssl http2;
        server_name _;

        ssl_certificate /etc/nginx/ssl/nginx-selfsigned.crt;
        ssl_certificate_key /etc/nginx/ssl/nginx-selfsigned.key;
        ssl_protocols TLSv1.2 TLSv1.3;
        ssl_ciphers HIGH:!aNULL:!MD5;

        # API proxy
        location /api/ {
            proxy_pass http://backend;
            proxy_http_version 1.1;
            proxy_set_header Upgrade $http_upgrade;
            proxy_set_header Connection 'upgrade';
            proxy_set_header Host $host;
            proxy_set_header X-Real-IP $remote_addr;
            proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
            proxy_set_header X-Forwarded-Proto $scheme;
            proxy_cache_bypass $http_upgrade;
        }

        # Socket.IO namespaces under /socket/
        location /socket/ {
            proxy_pass http://backend;
            proxy_http_version 1.1;
            proxy_set_header Upgrade $http_upgrade;
            proxy_set_header Connection "upgrade";
            proxy_set_header Host $host;
            proxy_set_header X-Real-IP $remote_addr;
            proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
            proxy_set_header X-Forwarded-Proto $scheme;
            proxy_cache_bypass $http_upgrade;
        }

        # Socket.IO Engine.IO protocol
        location /socket.io/ {
            proxy_pass http://backend;
            proxy_http_version 1.1;
            proxy_set_header Upgrade $http_upgrade;
            proxy_set_header Connection "upgrade";
            proxy_set_header Host $host;
            proxy_set_header X-Real-IP $remote_addr;
            proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
            proxy_set_header X-Forwarded-Proto $scheme;
            proxy_cache_bypass $http_upgrade;
        }

        # Health check
        location /health {
            access_log off;
            return 200 "healthy\\n";
            add_header Content-Type text/plain;
        }
    }
}
NGINX_CONF_EOF
fi

cat > /opt/agent-manager/docker-compose.yml << 'DOCKER_COMPOSE_EOF'
services:
  postgres:
    image: postgres:16-alpine
    container_name: agent-manager-postgres
    environment:
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
      POSTGRES_DB: postgres
    volumes:
      - postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U postgres']
      interval: 10s
      timeout: 5s
      retries: 5
    networks:
      - agent-manager-network

  backend-agent-manager:
    image: ghcr.io/forepath/agenstra-manager-api:latest
    pull_policy: always
    container_name: agent-manager-api
    environment:
      # Backend API configuration
      HOST: 0.0.0.0
      PORT: 3000
      NODE_ENV: production
      # Database configuration
      DB_HOST: postgres
      DB_PORT: 5432
      DB_USERNAME: postgres
      DB_PASSWORD: postgres
      DB_DATABASE: postgres
      # Dynamic configuration (authentication, GIT, cursor agent)
${variables.map((line) => `      ${line}`).join('\n')}
    expose:
      - "3000"
    volumes:
      # Mount Docker socket for Docker-in-Docker functionality
      - /var/run/docker.sock:/var/run/docker.sock
    depends_on:
      postgres:
        condition: service_healthy
    networks:
      - agent-manager-network
    restart: unless-stopped

  nginx:
    image: nginx:alpine
    container_name: agent-manager-nginx
    ports:
      - "3000:3000"
    volumes:
      - /opt/agent-manager/ssl:/etc/nginx/ssl:ro
      - /opt/agent-manager/nginx.conf:/etc/nginx/nginx.conf:ro
    depends_on:
      - backend-agent-manager
    networks:
      - agent-manager-network
    restart: unless-stopped

volumes:
  postgres_data:

networks:
  agent-manager-network:
    name: agent-manager-network
    driver: bridge
DOCKER_COMPOSE_EOF
`;
