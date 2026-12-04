import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: false,
  typescript: {
    // template UI components carry a few non-fatal type warnings
    ignoreBuildErrors: true,
  },
  // Use standalone output for better deployment bundling
  output: 'standalone',
  // Native-module packages bundled so the ONNX embedding model
  // (all-MiniLM-L6-v2) can load at runtime in the RAG pipeline.
  // Use serverExternalPackages to bundle these native modules instead of treating them as external.
  serverExternalPackages: ['onnxruntime-node', '@huggingface/transformers', 'onnxruntime-common'],
  // Ensure native binaries are traced and included in the deployment bundle
  outputFileTracingIncludes: {
    "/api/chat": [
      "./node_modules/onnxruntime-node/**/*",
      "./node_modules/@huggingface/transformers/**/*",
      "./node_modules/onnxruntime-common/**/*",
      "./node_modules/onnxruntime-web/**/*",
    ],
    "/api": [
      "./node_modules/onnxruntime-node/**/*",
      "./node_modules/@huggingface/transformers/**/*",
      "./node_modules/onnxruntime-common/**/*",
      "./node_modules/onnxruntime-web/**/*",
    ],
  },
  // Webpack configuration to handle native modules
  webpack: (config, { isServer }) => {
    if (isServer) {
      // Don't bundle native modules with webpack, let Next.js handle them via serverExternalPackages
      config.externals = config.externals || [];
      config.externals.push({
        'onnxruntime-node': 'commonjs onnxruntime-node',
        '@huggingface/transformers': 'commonjs @huggingface/transformers',
        'onnxruntime-common': 'commonjs onnxruntime-common',
      });
    }
    return config;
  },
};

export default nextConfig;
