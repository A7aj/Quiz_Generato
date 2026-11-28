
import React, { useState, useEffect } from 'react';
import { 
  ShieldCheck, 
  Laptop, 
  CheckCircle,
  AlertCircle,
  MessageSquare,
  Mail
} from 'lucide-react';

interface AccessGateProps {
  onUnlock: () => void;
}

const AccessGate: React.FC<AccessGateProps> = ({ onUnlock }) => {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [deviceId, setDeviceId] = useState<number>(0);

  // إعدادات المطور
  const ADMIN_EMAIL = "abd.7ajj@gmail.com"; 
  const WHATSAPP_NUMBER = "9747129145";
  const SECRET_KEY = 2025; 

  useEffect(() => {
    const storedId = localStorage.getItem('device_unique_id');
    if (storedId) {
      setDeviceId(parseInt(storedId, 10));
    } else {
      const newId = Math.floor(Math.random() * 8999) + 1000;
      localStorage.setItem('device_unique_id', newId.toString());
      setDeviceId(newId);
    }
  }, []);

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    const inputCode = parseInt(code.trim(), 10);
    
    if (isNaN(inputCode)) {
        setError('الرجاء إدخال أرقام فقط.');
        return;
    }

    if (inputCode === deviceId + SECRET_KEY) {
      localStorage.setItem('app_access_token', 'valid');
      onUnlock();
    } else {
      setError('كود التفعيل غير صحيح لهذا الجهاز.');
    }
  };

  const handleFreeTrial = () => {
      if (confirm("سيتم تفعيل الوضع التجريبي لهذه الجلسة فقط.\nعند تحديث الصفحة سيطلب منك الكود مرة أخرى.\n\nهل تريد المتابعة؟")) {
        onUnlock();
      }
  };

  const subject = "طلب كود تفعيل - برنامج صانع الاختبارات";
  const body = `مرحباً،\nأرغب في الحصول على كود التفعيل لاستخدام البرنامج.\n\nرقم جهازي هو: ${deviceId}\n\n(يرجى تزويدي بكود التفعيل الخاص بهذا الرقم)\nشكراً.`;

  const handleRequestCode = () => {
    const s = encodeURIComponent(subject);
    const b = encodeURIComponent(body);
    window.location.href = `mailto:${ADMIN_EMAIL}?subject=${s}&body=${b}`;
  };

  const handleGmailRequest = () => {
    const s = encodeURIComponent(subject);
    const b = encodeURIComponent(body);
    window.open(`https://mail.google.com/mail/?view=cm&fs=1&to=${ADMIN_EMAIL}&su=${s}&body=${b}`, '_blank');
  };

  const handleWhatsAppRequest = () => {
    const text = `مرحباً،\nأرغب في الحصول على كود التفعيل.\nرقم جهازي هو: *${deviceId}*`;
    const encodedText = encodeURIComponent(text);
    window.open(`https://wa.me/${WHATSAPP_NUMBER}?text=${encodedText}`, '_blank');
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-b from-slate-50 via-slate-100 to-indigo-50/40 p-4 font-sans" dir="rtl">
      <div className="bg-white/95 backdrop-blur-xl p-8 sm:p-10 rounded-3xl shadow-xl shadow-slate-200/50 max-w-md w-full text-center border border-slate-200/80">
        
        {/* Header Icon */}
        <div className="mb-6 flex justify-center">
          <div className="w-20 h-20 bg-gradient-to-tr from-indigo-500 to-blue-500 rounded-3xl flex items-center justify-center shadow-lg shadow-indigo-500/25 relative text-white">
            <ShieldCheck className="w-10 h-10" />
            <div className="absolute -bottom-1.5 -right-1.5 bg-emerald-500 rounded-full p-1 border-2 border-white text-white shadow-xs">
                 <CheckCircle className="w-3.5 h-3.5" />
            </div>
          </div>
        </div>
        
        <h1 className="text-2xl font-extrabold text-slate-800 mb-2">نظام التحقق الذكي</h1>
        <p className="text-slate-500 mb-6 text-xs sm:text-sm leading-relaxed">
          هذا التطبيق مقترن بخصائص جهازك الحالي لضمان بيئة عمل موثوقة ومحمية.
        </p>

        {/* Device ID Display */}
        <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-4 mb-6">
            <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-indigo-600 mb-1">
              <Laptop className="w-3.5 h-3.5" />
              <span>مُعرّف جهازك الحالي</span>
            </div>
            <p className="text-3xl font-mono font-extrabold text-slate-800 tracking-widest">{deviceId}</p>
        </div>

        {/* Form */}
        <form onSubmit={handleLogin} className="space-y-4">
          <div className="relative">
            <input
              type="tel"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="أدخل كود التفعيل"
              className="w-full px-4 py-3.5 border-2 border-slate-200 rounded-2xl focus:border-indigo-600 focus:ring-4 focus:ring-indigo-500/10 outline-none transition text-center text-xl tracking-widest font-mono font-bold bg-white text-slate-900 placeholder-slate-400"
            />
          </div>
          
          {error && (
            <div className="flex items-center justify-center gap-1.5 text-rose-600 text-xs font-bold bg-rose-50 p-2.5 rounded-xl border border-rose-100">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            className="w-full py-3.5 px-4 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white font-extrabold rounded-2xl transition shadow-lg shadow-indigo-600/20 transform active:scale-98"
          >
            تفعيل والبدء
          </button>
        </form>

        <div className="mt-4 text-center">
             <button
              onClick={handleFreeTrial}
              className="text-xs font-bold text-slate-500 hover:text-indigo-600 underline transition"
            >
              تجربة مجانية سريعة (جلسة استكشافية)
            </button>
        </div>

        <div className="mt-8 pt-6 border-t border-slate-100">
          <p className="text-xs text-slate-500 mb-3 font-medium">طلب كود التفعيل المباشر عبر:</p>
          
          <div className="flex flex-col space-y-2.5">
            {/* WhatsApp */}
            <button
              onClick={handleWhatsAppRequest}
              className="text-white bg-emerald-600 hover:bg-emerald-500 font-bold text-xs sm:text-sm px-4 py-3 rounded-xl transition flex items-center justify-center w-full shadow-xs gap-2"
            >
               <MessageSquare className="w-4 h-4" />
               <span>طلب كود فوري عبر WhatsApp</span>
            </button>

             {/* Gmail */}
             <button
              onClick={handleGmailRequest}
              className="text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 font-bold text-xs sm:text-sm px-4 py-3 rounded-xl transition flex items-center justify-center w-full shadow-xs gap-2"
            >
              <Mail className="w-4 h-4 text-rose-500" />
              <span>طلب كود عبر Gmail</span>
            </button>

            <button
              onClick={handleRequestCode}
              className="text-slate-400 hover:text-slate-600 font-medium text-xs hover:underline pt-1 text-center"
            >
              خيارات بريد إلكتروني أخرى
            </button>
          </div>
        </div>
      </div>
      <p className="mt-6 text-slate-400 text-xs font-mono">Device Verification • Gemini Flash Ready</p>
    </div>
  );
};

export default AccessGate;
