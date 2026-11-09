module.exports = {
  apps: [
    {
      name: "harborline",
      cwd: __dirname,
      script: "node_modules/next/dist/bin/next",
      args: "start -p 3000",
      exec_mode: "fork",
      instances: 1,
      env: { NODE_ENV: "production" },
      // A restart throws away every warm cache and connection, so only restart for a real leak. 1 vCPU / 4 GB box.
      max_memory_restart: "1200M",
      autorestart: true,
    },
  ],
};