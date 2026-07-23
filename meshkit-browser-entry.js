// Browser entry point for @ipfs-meshkit/meshkit S3 client
// Exposes createS3Client and createFilOneClient as window.MeshkitS3

const { createS3Client, createFilOneClient } = require('@ipfs-meshkit/meshkit');

window.MeshkitS3 = {
  createS3Client: createS3Client,
  createFilOneClient: createFilOneClient,
};
