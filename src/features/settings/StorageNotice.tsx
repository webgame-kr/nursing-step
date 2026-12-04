import { Notice } from '../../components/common/ui';
import { useStorageRevision } from '../../hooks/useStorageRevision';
import { clearStorageError, getStorageError, isPersistent } from '../../storage/local-store';

export function StorageNotice() {
  useStorageRevision();
  const error = getStorageError();
  return (
    <div className="space-y-2">
      {error && (
        <Notice tone="warn">
          {error}{' '}
          <button type="button" className="underline" onClick={clearStorageError}>
            알림 닫기
          </button>
        </Notice>
      )}
      <Notice tone={isPersistent() ? 'info' : 'warn'}>
        학습 기록은 <b>이 브라우저에만</b> 저장되며 다른 기기·브라우저와 동기화되지 않습니다. 브라우저 데이터를 지우면 함께 지워집니다. 실제 환자 정보를 입력하지 마세요.
        {!isPersistent() && ' 지금은 브라우저 저장소를 쓸 수 없어 창을 닫으면 기록이 사라집니다.'}
      </Notice>
    </div>
  );
}
