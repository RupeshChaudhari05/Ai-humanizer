import fetch from 'node-fetch';

async function main() {
  const loginResponse = await fetch('http://localhost:4000/api/v1/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@demo.com', password: 'Admin@12345' }),
  });

  console.log('LOGIN_STATUS', loginResponse.status);
  const loginBody = await loginResponse.text();
  console.log('LOGIN_BODY', loginBody);

  let token;
  try {
    token = JSON.parse(loginBody).accessToken;
  } catch (err) {
    console.error('LOGIN_PARSE_ERR', String(err));
    process.exit(1);
  }

  console.log('TOKEN_LEN', token?.length);
  const analyticsResponse = await fetch('http://localhost:4000/api/v1/analytics/overview', {
    method: 'GET',
    headers: { Authorization: 'Bearer ' + token },
  });

  console.log('ANALYTICS_STATUS', analyticsResponse.status);
  console.log('ANALYTICS_BODY', await analyticsResponse.text());
}

main().catch((err) => {
  console.error('ERROR', err);
  process.exit(1);
});
