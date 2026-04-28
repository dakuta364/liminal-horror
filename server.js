const express = require('express');
const http = require('http');
const os = require('os');

const app = express();
const server = http.createServer(app);
const STATIC_PORT = process.env.PORT || 8080;

app.use(express.static(__dirname));
app.get('/favicon.ico', (req, res) => res.status(204).end());

function getLocalIp() {
    const interfaces = os.networkInterfaces();
    for (const iface of Object.values(interfaces)) {
        for (const alias of iface || []) {
            if (alias.family === 'IPv4' && !alias.internal) return alias.address;
        }
    }
    return 'localhost';
}

server.listen(STATIC_PORT, '0.0.0.0', () => {
    const localIP = getLocalIp();

    console.log('\n' + '='.repeat(56));
    console.log('  THE THRESHOLD: WEB EXPERIENCE  -  LOCAL SERVER READY');
    console.log('='.repeat(56));
    console.log(`  Target URL: http://localhost:${STATIC_PORT}`);
    console.log(`  Remote:     http://${localIP}:${STATIC_PORT}`);
    console.log('='.repeat(56) + '\n');
});
