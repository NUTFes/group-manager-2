import { useCallback, useRef, useState } from 'react';

/**
 * 送信の二度押しを防ぐフック
 *
 * guard で包んだ処理は、実行中に再び呼ばれても何もせず undefined を返す。
 * 再描画を待たずに弾くため、ボタンの無効化が間に合わない素早い連打にも効く。
 * isSubmitting は送信ボタンの無効化に使う。
 */
export const useSubmitGuard = () => {
  const isRunningRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const guard = useCallback(
    <Args extends unknown[], Result>(fn: (...args: Args) => Promise<Result>) =>
      async (...args: Args): Promise<Result | undefined> => {
        if (isRunningRef.current) return undefined;
        isRunningRef.current = true;
        setIsSubmitting(true);
        try {
          return await fn(...args);
        } finally {
          isRunningRef.current = false;
          setIsSubmitting(false);
        }
      },
    []
  );

  return { isSubmitting, guard };
};
