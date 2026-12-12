FROM node:22-alpine
WORKDIR /app
COPY index.mjs ./
ENV PORT=8787
ENV DATA_DIR=/data
EXPOSE 8787
CMD ["node", "index.mjs"]
