/** Wraps every word in its own span, so a sentence can fill with ink word by word. */
export const splitWords = (el: HTMLElement): HTMLElement[] => {
  const words = el.textContent!.trim().split(/\s+/).map((text) => {
    const word = document.createElement('span');
    word.textContent = text;
    return word;
  });
  el.replaceChildren(...words.flatMap((word, i) => (i ? [' ', word] : [word])));
  return words;
};
