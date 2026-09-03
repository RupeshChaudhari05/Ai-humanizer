import fetch from 'node-fetch';

async function main() {
  const loginRes = await fetch('http://localhost:4000/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@demo.com', password: 'Admin@12345' }),
  });
  const loginBody = await loginRes.json();
  console.log('LOGIN_STATUS', loginRes.status);
  console.log('LOGIN_BODY', loginBody);
  const token = loginBody.accessToken;
  const proxyRes = await fetch('http://localhost:5173/api/v1/analytics/overview', {
    method: 'GET',
    headers: { Authorization: 'Bearer ' + token },
  });
  console.log('PROXY_STATUS', proxyRes.status);
  console.log('PROXY_BODY', await proxyRes.text());
}

main().catch((err) => {
  console.error('ERROR', err);
  process.exit(1);
});
