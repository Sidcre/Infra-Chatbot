
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: false,

  typescript: {
    // Ignore non-fatal template UI type errors.
    ignoreBuildErrors: true,
  },

  // Keep Hugging Face and ONNX Runtime as external Node.js packages.
  serverExternalPackages: [
    "@huggingface/transformers",
    "onnxruntime-node",
    "onnxruntime-common",
  ],

  // Include ONNX Runtime dependencies in the Vercel serverless function.
  outputFileTracingIncludes: {
    "/api/chat": [
      "./node_modules/@huggingface/transformers/**/*",
      "./node_modules/onnxruntime-node/**/*",
      "./node_modules/onnxruntime-common/**/*",
    ],
  },
};

export default nextConfig;
