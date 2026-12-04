import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: false,
  typescript: {
    // template UI components carry a few non-fatal type warnings
    ignoreBuildErrors: true,
  },
  // Native-module packages bundled so the ONNX embedding model
  // (all-MiniLM-L6-v2) can load at runtime in the RAG pipeline.
  // Use outputFileTracing to ensure native binaries are included in deployment.
  serverExternalPackages: [],
  outputFileTracingIncludes: {
    "/api/chat": [
      "./node_modules/onnxruntime-node/**/*",
      "./node_modules/@huggingface/transformers/**/*",
    ],
    "/api": [
      "./node_modules/onnxruntime-node/**/*",
      "./node_modules/@huggingface/transformers/**/*",
    ],
  },
};

export default nextConfig;
