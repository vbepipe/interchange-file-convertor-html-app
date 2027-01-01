# docker build --tag interchange --file server/Dockerfile .
# docker run --publish 8080:8080 --read-only --tmpfs /tmp interchange
FROM nginxinc/nginx-unprivileged:stable-alpine
COPY server/nginx-docker.conf /etc/nginx/conf.d/default.conf
COPY public /var/www/interchange
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -q --spider http://127.0.0.1:8080/ || exit 1
