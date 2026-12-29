document.getElementById('allow').addEventListener('click', async () => {
  const result = document.getElementById('result');
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => track.stop());
    result.textContent = 'All set. You can close this tab, then press the big button in Nova.';
  } catch {
    result.textContent = 'The microphone is still off. Press the icon beside the web address to allow it, then try again.';
  }
});
