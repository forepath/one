/** Saves the content as a file, in the download folder of the browser. */
export function saveFile(content: Blob, fileName: string): void {
  const url = URL.createObjectURL(content);
  const link = document.createElement('a');

  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  link.click();
  // Some browsers start the download only after the click was handled
  setTimeout(() => URL.revokeObjectURL(url));
}

/** Saves a text as a file, see {@link saveFile}. */
export function saveTextFile(text: string, fileName: string): void {
  saveFile(new Blob([text], { type: 'text/plain;charset=utf-8' }), fileName);
}
