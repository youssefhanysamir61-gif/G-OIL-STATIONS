import { useCallback, useEffect, useRef, useState } from 'react';
import {
  deleteDoc,
  deleteField,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import { SponsoredAd, SponsoredMediaType } from '../types/station';

const SPONSORED_DOC_ID = 'main';
const SPONSORED_DOC_PATH = `sponsoredAds/${SPONSORED_DOC_ID}`;

interface RawSponsoredAdDoc {
  mediaType?: string;
  mediaUrl?: string;
  title?: string;
  isActive?: boolean;
  createdAt?: { toMillis?: () => number };
  updatedAt?: { toMillis?: () => number };
}

export function isValidSponsoredMediaUrl(
  mediaType: SponsoredMediaType,
  rawUrl: string
): boolean {
  const url = rawUrl.trim();
  if (!url || url.length > 160000) return false;
  if (/^https:\/\/.+/.test(url)) return true;
  if (
    mediaType === 'image' &&
    /^data:image\/(jpeg|jpg|png|webp);base64,.+/.test(url)
  ) {
    return true;
  }
  return false;
}

interface UseSponsoredAdParams {
  authReady: boolean;
  isAdmin: boolean;
}

export function useSponsoredAd({ authReady, isAdmin }: UseSponsoredAdParams) {
  const [sponsoredAd, setSponsoredAd] = useState<SponsoredAd | null>(null);
  const [sponsoredAdLoaded, setSponsoredAdLoaded] = useState(false);
  const [sponsoredAdError, setSponsoredAdError] = useState<string | null>(null);
  const hasExistingDocRef = useRef(false);

  useEffect(() => {
    if (!authReady) return;
    const adRef = doc(db, 'sponsoredAds', SPONSORED_DOC_ID);

    const unsubscribe = onSnapshot(
      adRef,
      (docSnap) => {
        if (!docSnap.exists()) {
          hasExistingDocRef.current = false;
          setSponsoredAd(null);
          setSponsoredAdLoaded(true);
          setSponsoredAdError(null);
          return;
        }

        hasExistingDocRef.current = true;
        const data = docSnap.data() as RawSponsoredAdDoc;
        const mediaType: SponsoredMediaType | null =
          data.mediaType === 'image' || data.mediaType === 'video'
            ? data.mediaType
            : null;
        const mediaUrl =
          typeof data.mediaUrl === 'string' ? data.mediaUrl.trim() : '';

        if (!mediaType || !isValidSponsoredMediaUrl(mediaType, mediaUrl)) {
          setSponsoredAd(null);
          setSponsoredAdLoaded(true);
          setSponsoredAdError(null);
          return;
        }

        const createdMs =
          typeof data.createdAt?.toMillis === 'function'
            ? data.createdAt.toMillis()
            : Date.now();
        const updatedMs =
          typeof data.updatedAt?.toMillis === 'function'
            ? data.updatedAt.toMillis()
            : createdMs;

        setSponsoredAd({
          id: docSnap.id,
          mediaType,
          mediaUrl,
          title:
            typeof data.title === 'string' && data.title.trim().length > 0
              ? data.title.trim()
              : undefined,
          isActive: data.isActive === true,
          createdAt: createdMs,
          updatedAt: updatedMs,
        });
        setSponsoredAdLoaded(true);
        setSponsoredAdError(null);
      },
      (error) => {
        setSponsoredAdLoaded(true);
        const code = (error as { code?: string })?.code ?? '';
        // Non-admin users hit permission-denied when the sponsored ad is disabled.
        if (code === 'permission-denied') {
          setSponsoredAd(null);
          setSponsoredAdError(null);
          return;
        }
        console.error('Sponsored ad snapshot error:', error);
        if (isAdmin) {
          setSponsoredAdError('تعذر تحميل بيانات الإعلان الممول حالياً.');
        }
      }
    );

    return unsubscribe;
  }, [authReady, isAdmin]);

  const saveSponsoredAd = useCallback(
    async (input: {
      mediaType: SponsoredMediaType;
      mediaUrl: string;
      title?: string;
      isActive: boolean;
    }): Promise<boolean> => {
      const uid = auth.currentUser?.uid;
      if (!uid || !isAdmin) {
        setSponsoredAdError('يجب تسجيل الدخول بحساب الأدمن لإدارة الإعلان الممول.');
        return false;
      }

      const trimmedUrl = input.mediaUrl.trim();
      if (!isValidSponsoredMediaUrl(input.mediaType, trimmedUrl)) {
        setSponsoredAdError(
          input.mediaType === 'video'
            ? 'يرجى إدخال رابط فيديو آمن (يبدأ بـ https://) من يوتيوب أو فيميو أو رابط فيديو مباشر.'
            : 'يرجى رفع صورة صالحة أو إدخال رابط صورة يبدأ بـ https://.'
        );
        return false;
      }

      const trimmedTitle = input.title?.trim().slice(0, 120) ?? '';
      const adRef = doc(db, 'sponsoredAds', SPONSORED_DOC_ID);
      const isUpdate = hasExistingDocRef.current;

      try {
        if (isUpdate) {
          const patch: Record<string, unknown> = {
            mediaType: input.mediaType,
            mediaUrl: trimmedUrl,
            title: trimmedTitle ? trimmedTitle : deleteField(),
            isActive: input.isActive,
            updatedAt: serverTimestamp(),
          };
          await updateDoc(adRef, patch);
        } else {
          const payload: Record<string, unknown> = {
            mediaType: input.mediaType,
            mediaUrl: trimmedUrl,
            isActive: input.isActive,
            authorUid: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (trimmedTitle) {
            payload.title = trimmedTitle;
          }
          await setDoc(adRef, payload);
          hasExistingDocRef.current = true;
        }
        setSponsoredAdError(null);
        return true;
      } catch (err) {
        setSponsoredAdError('تعذر حفظ الإعلان الممول. تأكد من الصلاحية والرابط ثم حاول مرة أخرى.');
        handleFirestoreError(
          err,
          isUpdate ? OperationType.UPDATE : OperationType.CREATE,
          SPONSORED_DOC_PATH
        );
      }
    },
    [isAdmin]
  );

  const deleteSponsoredAd = useCallback(async (): Promise<boolean> => {
    const uid = auth.currentUser?.uid;
    if (!uid || !isAdmin) {
      setSponsoredAdError('يجب تسجيل الدخول بحساب الأدمن لحذف الإعلان الممول.');
      return false;
    }

    try {
      await deleteDoc(doc(db, 'sponsoredAds', SPONSORED_DOC_ID));
      hasExistingDocRef.current = false;
      setSponsoredAd(null);
      setSponsoredAdError(null);
      return true;
    } catch (err) {
      setSponsoredAdError('تعذر حذف الإعلان الممول.');
      handleFirestoreError(err, OperationType.DELETE, SPONSORED_DOC_PATH);
    }
  }, [isAdmin]);

  return {
    sponsoredAd,
    sponsoredAdLoaded,
    sponsoredAdError,
    saveSponsoredAd,
    deleteSponsoredAd,
  };
}
