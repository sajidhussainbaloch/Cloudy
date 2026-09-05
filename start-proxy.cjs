const { startProxy } = require('./dist/main/proxy/server');
const path = require('path');

// Load .env manually
try {
  const fs = require('fs');
  const envPath = path.join(__dirname, '.env');
  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, 'utf-8');
    for (const line of content.split('\n')) {
      const match = line.trim().match(/^(\w+)=(.+)$/);
      if (match) process.env[match[1]] = match[2].trim();
    }
  }
} catch (e) {}

startProxy({ debug: true }).then(() => {
  console.log('Proxy running on http://127.0.0.1:3456');
  console.log('Point ANTHROPIC_BASE_URL to http://127.0.0.1:3456');
}).catch(console.error);
