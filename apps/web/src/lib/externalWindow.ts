export type PreparedExternalWindow = Window | null;

export function prepareExternalWindow(): PreparedExternalWindow {
  if (typeof window === 'undefined') {
    return null;
  }

  const preparedWindow = window.open('about:blank', '_blank');
  if (preparedWindow) {
    preparedWindow.opener = null;
  }

  return preparedWindow;
}

export function openExternalUrl(url: string, preparedWindow?: PreparedExternalWindow) {
  if (typeof window === 'undefined') {
    return;
  }

  if (preparedWindow && !preparedWindow.closed) {
    preparedWindow.location.href = url;
    return;
  }

  const openedWindow = window.open(url, '_blank', 'noopener,noreferrer');
  if (!openedWindow) {
    window.location.assign(url);
  }
}

export function closePreparedExternalWindow(preparedWindow?: PreparedExternalWindow) {
  if (preparedWindow && !preparedWindow.closed) {
    preparedWindow.close();
  }
}
