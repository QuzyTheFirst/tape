// Sends the choice to your inbox through Web3Forms. Returns true only if it really went out.
export async function sendChoice(choice, number, key, fetchFn = fetch) {
  if (!key) {
    console.warn('No Web3Forms key in js/config.js');
    return false;
  }
  const message = [
    `Что делаем: ${choice.what}`, `Задание: ${choice.task}`, '', 'Когда ей удобно:',
    ...choice.options.map((o) => `- ${o.dateText}, ${o.from} - ${o.to}`),
    ...(choice.arranged ? ['', 'Это нужно организовать заранее.'] : []),
  ].join('\n');
  try {
    const res = await fetchFn('https://api.web3forms.com/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ access_key: key, subject: `Свидание ${number}: ${choice.what}`, from_name: 'Date tapes', message }),
      signal: AbortSignal.timeout(15000),
    });
    return res.ok && (await res.json()).success === true;
  } catch {
    return false;
  }
}
