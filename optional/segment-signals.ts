export type SegmentSignalsTarget = {
  signalsPluginReady?: (SignalsPlugin: new () => unknown) => void;
};

export function loadSegmentSignals(
  target: SegmentSignalsTarget,
  register: (plugin: unknown) => void,
  signalsUrl: string,
  onReady: () => void,
  onError: (error: Error) => void,
  firstScript?: HTMLScriptElement,
): void {
  let settled = false;

  const fail = (error: Error) => {
    if (settled) {
      return;
    }

    settled = true;
    delete target.signalsPluginReady;
    onError(error);
  };

  target.signalsPluginReady = (SignalsPlugin) => {
    if (settled) {
      return;
    }

    try {
      register(new SignalsPlugin());
    } catch (error) {
      fail(
        error instanceof Error
          ? error
          : new Error("Segment Signals plugin registration failed."),
      );
      return;
    }

    settled = true;
    delete target.signalsPluginReady;
    onReady();
  };

  const signalsScript = document.createElement("script");
  signalsScript.type = "text/javascript";
  signalsScript.src = signalsUrl;
  signalsScript.async = true;
  signalsScript.onload = () => {
    if (!settled) {
      fail(
        new Error(
          "Segment Signals loaded without invoking signalsPluginReady.",
        ),
      );
    }
  };
  signalsScript.onerror = () => {
    fail(new Error(`Failed to load Segment Signals from ${signalsUrl}.`));
  };

  const insertionPoint = firstScript?.parentNode;
  if (insertionPoint) {
    insertionPoint.insertBefore(signalsScript, firstScript);
  } else {
    document.head.appendChild(signalsScript);
  }
}
