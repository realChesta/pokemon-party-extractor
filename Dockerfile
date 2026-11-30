FROM nginx:1.30.8-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY index.html styles.css parser.js gen4-items.js app.js /usr/share/nginx/html/

EXPOSE 80
