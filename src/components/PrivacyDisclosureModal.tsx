import React, { useEffect, useState } from 'react';
import {
  Bell,
  Camera,
  CheckCircle2,
  MapPin,
  ShieldCheck,
  Square,
  UserRound,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import {
  speakArabicNativeOrWeb,
  stopArabicSpeechNativeOrWeb,
} from '../utils/platform';
import {
  MISTER_TITLE,
  formatMisterName,
  stripMisterPrefix,
} from '../utils/directionsAr';

interface PrivacyDisclosureModalProps {
  isOpen: boolean;
  requireAcceptance: boolean;
  initialUserName?: string;
  onAccept: (userName: string) => void;
  onClose: () => void;
}

export const PrivacyDisclosureModal: React.FC<PrivacyDisclosureModalProps> = ({
  isOpen,
  requireAcceptance,
  initialUserName = '',
  onAccept,
  onClose,
}) => {
  const [nameInput, setNameInput] = useState(() =>
    stripMisterPrefix(initialUserName)
  );
  const [nameError, setNameError] = useState<string | null>(null);
  const [isTestingVoice, setIsTestingVoice] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setNameInput(stripMisterPrefix(initialUserName));
      setNameError(null);
      setIsTestingVoice(false);
      setVoiceError(null);
    } else {
      stopArabicSpeechNativeOrWeb();
      setIsTestingVoice(false);
      setVoiceError(null);
    }
  }, [isOpen, initialUserName]);

  useEffect(() => {
    return () => {
      stopArabicSpeechNativeOrWeb();
    };
  }, []);

  if (!isOpen) return null;

  const formattedPreviewName = formatMisterName(nameInput);

  const handlePreviewVoice = () => {
    if (isTestingVoice) {
      stopArabicSpeechNativeOrWeb();
      setIsTestingVoice(false);
      return;
    }
    const sampleName = formattedPreviewName || `${MISTER_TITLE} هاني`;
    const phrase = `أيوة يا ${sampleName}، على مهلك وخليك رايق، دلوقتي خش يمين، ولو الطريق طويل هسمّعك شوية موسيقى!`;
    setVoiceError(null);
    void speakArabicNativeOrWeb({
      text: phrase,
      volume: 1,
      withChime: true,
      onStart: () => {
        setIsTestingVoice(true);
        setVoiceError(null);
      },
      onEnd: () => setIsTestingVoice(false),
      onError: () => {
        setIsTestingVoice(false);
        setVoiceError(
          'ارفع صوت الوسائط في جهازك، ولو لم تسمع النطق تأكد من تفعيل صوت اللغة العربية في إعدادات الجوال أو المتصفح.'
        );
      },
    });
  };

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = formatMisterName(nameInput);
    if (requireAcceptance && !cleaned) {
      setNameError('يرجى كتابة اسمك أولاً ليتم مناداتك به أثناء التوجيه الصوتي.');
      return;
    }
    setNameError(null);
    onAccept(cleaned);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="privacy-disclosure-title"
    >
      <form
        onSubmit={handleConfirm}
        className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-slate-200 overflow-hidden max-h-[90dvh] flex flex-col"
      >
        <div className="px-4 py-3.5 bg-emerald-700 text-white flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-800 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2
                id="privacy-disclosure-title"
                className="text-base font-bold leading-tight"
              >
                {requireAcceptance
                  ? 'مرحباً بك في محطات جي اويل'
                  : 'سياسة الخصوصية واسم السائق'}
              </h2>
              <p className="text-xs text-emerald-100">
                تطبيق محطات جي اويل — إعداد الاسم وحماية بياناتك
              </p>
            </div>
          </div>
          {!requireAcceptance && (
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق سياسة الخصوصية"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-emerald-100 hover:text-white hover:bg-emerald-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <div className="p-4 space-y-3.5 overflow-y-auto text-xs sm:text-sm text-slate-700 leading-relaxed">
          {/* Personalized Name Capture for Arabic Voice Guidance */}
          <div className="rounded-2xl border-2 border-emerald-300 bg-emerald-50/70 p-3.5 space-y-2">
            <label
              htmlFor="driver-voice-name"
              className="flex items-center gap-2 text-xs sm:text-sm font-extrabold text-emerald-950"
            >
              <UserRound className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>اسمك الكريم (للتوجيه الصوتي الشخصي)</span>
            </label>
            <div className="flex items-stretch rounded-xl border border-emerald-300 bg-white overflow-hidden focus-within:ring-2 focus-within:ring-emerald-600">
              <span
                aria-hidden="true"
                className="inline-flex items-center px-3 bg-emerald-700 text-white text-sm font-extrabold select-none shrink-0"
              >
                {MISTER_TITLE}
              </span>
              <input
                id="driver-voice-name"
                type="text"
                maxLength={35}
                autoFocus={requireAcceptance}
                value={nameInput}
                onChange={(e) => {
                  setNameInput(e.target.value);
                  if (nameError) setNameError(null);
                }}
                placeholder="مثال: هاني أو يوسف"
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />
            </div>
            {nameError && (
              <p className="text-xs font-bold text-red-700 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
                {nameError}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-emerald-900 min-w-0 flex-1">
                <Volume2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                <span className="truncate">
                  {formattedPreviewName
                    ? `«أيوة يا ${formattedPreviewName}، دلوقتي خش يمين!»`
                    : `«أيوة يا ${MISTER_TITLE} هاني، دلوقتي خش يمين!»`}
                </span>
              </div>
              <button
                type="button"
                onClick={handlePreviewVoice}
                className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors shrink-0 ${
                  isTestingVoice
                    ? 'bg-slate-900 text-white'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                }`}
              >
                {isTestingVoice ? (
                  <>
                    <Square className="w-3 h-3 fill-current shrink-0" />
                    <span>إيقاف</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="w-3.5 h-3.5 shrink-0" />
                    <span>اسمع الصوت</span>
                  </>
                )}
              </button>
            </div>
            {voiceError && (
              <p className="text-[11px] font-semibold text-amber-900 bg-amber-50 border border-amber-300 rounded-lg px-2.5 py-1.5 leading-relaxed">
                {voiceError}
              </p>
            )}
            <p className="text-[11px] text-slate-600">
              يُحفظ اسمك محلياً على جهازك فقط ويمكنك تعديله في أي وقت من زر «الخصوصية والاسم» بالأسفل.
            </p>
          </div>

          <p className="text-xs text-slate-600">
            يحترم تطبيق <strong>محطات جي اويل</strong> خصوصيتك بالكامل. توضح البنود
            التالية كيف نستخدم صلاحيات الجهاز ومتى تتم مشاركة موقعك بموافقتك الصريحة:
          </p>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex items-start gap-2.5">
            <MapPin className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-slate-900">
                1. الموقع الجغرافي (الموقع أثناء الخدمة الأمامية)
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                يُستخدم موقعك الحقيقي للتوجيه نحو المحطات، وتنبيه «وصلت بالسلامة»،
                ورسم رحلتك في سجل التحركات، وتحديث «مشاركة موقعي المباشر» عند تفعيله.
                عند تفعيل مشاركة الموقع أو مراقبة الوصول في الخلفية، يظهر إشعار دائم
                واضح على جهازك ويمكنك إيقافه فوراً بضغطة واحدة.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex items-start gap-2.5">
            <Camera className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-slate-900">
                2. كاميرا الهاتف (وضع الملاحة بالواقع المعزز فقط)
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                تُطلب صلاحية الكاميرا فقط عند تشغيل وضع «كاميرا الواقع المعزز» لعرض أسهم الاتجاه
                الافتراضية فوق صورة الطريق مباشرة على جهازك. لا يتم تسجيل أو حفظ أو
                رفع أي صور أو فيديو من الكاميرا لأي خادم.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex items-start gap-2.5">
            <Bell className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-slate-900">
                3. الإشعارات والتوجيه الصوتي العربي
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                تُستخدم الإشعارات لتنبيهك فور التأكد من وصولك في ميزة «وصلت بالسلامة»
                ولتذكيرك بنشاط تتبع الموقع المباشر أثناء الخلفية.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex items-start gap-2.5">
            <Users className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-slate-900">
                4. أرقام الطوارئ وسجل التحركات
              </div>
              <p className="text-xs text-slate-600 mt-0.5">
                تُحفظ أرقام أصحابك في زر الاستغاثة وسجل رحلاتك محلياً على جهازك فقط. لا يتم
                رفع أرقام جهات الاتصال ولا يتم إرسال أي رسالة استغاثة أو وصول إلا عندما
                تختار ذلك بنفسك، كما يمكنك حذف سجل التحركات في أي وقت.
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-950">
            تم تطوير التطبيق بواسطة <strong>المهندس يوسف هاني سمير عزالدين</strong>.
            روابط مشاركة الموقع المباشر محمية برموز عشوائية غير قابلة للتخمين وتنتهي
            صلاحيتها تلقائياً أو فور الضغط على إيقاف المشاركة.
          </div>
        </div>

        <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex items-center gap-2 shrink-0">
          <button
            type="submit"
            className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              {requireAcceptance ? 'موافق ومتابعة استخدام التطبيق' : 'حفظ وإغلاق'}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
};
