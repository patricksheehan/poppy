import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { parseChoice, type Choice } from '../core/choice.ts';
import { readChoice, writeChoice } from './widget';

/** The chosen modes, remembered and shared with the widget. Undefined until storage has been read. */
export function useChoice() {
  const [choice, setChoice] = useState<Choice>();

  useEffect(() => {
    const read = () =>
      readChoice()
        .catch(() => null)
        .then((stored) => {
          const next = parseChoice(stored);
          // The same object when nothing changed, so nothing is drawn or loaded again.
          setChoice((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
        });
    read();
    // The widget's buttons may have changed it.
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') read();
    });
    return () => subscription.remove();
  }, []);

  const saveChoice = useCallback((next: Choice) => {
    setChoice(next);
    // If storage fails, the choice still works until the app is next opened.
    writeChoice(JSON.stringify(next)).catch((e) => console.warn('Could not save the modes', e));
  }, []);

  return { choice, saveChoice };
}
