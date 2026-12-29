const getPayoneerPaymentUrl = () => {
  const configuredUrl = process.env.PAYONEER_PAYMENT_URL;
  if (!configuredUrl) return null;

  try {
    const url = new URL(configuredUrl);
    const isPayoneerHost = url.hostname === 'payoneer.com' || url.hostname.endsWith('.payoneer.com');
    if (url.protocol !== 'https:' || !isPayoneerHost) return null;
    return url.toString();
  } catch {
    return null;
  }
};

module.exports = getPayoneerPaymentUrl;
