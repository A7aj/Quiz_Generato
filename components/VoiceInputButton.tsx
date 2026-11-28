import React, { useState, useEffect, useRef } from 'react';
import { Mic } from 'lucide-react';

interface VoiceInputButtonProps {
  currentValue: string;
  onValueChange: (newValue: string) => void;
  className?: string;
  size?: 'compact' | 'standard' | 'icon-only';
  placeholderHint?: string;
}

export const VoiceInputButton: React.FC<VoiceInputButtonProps> = ({
  currentValue,
  onValueChange,
  className = '',
  size = 'standard',
}) => {
  const [isListening, setIsListening] = useState(false);

  // References to preserve recognition instance across renders and avoid GC
  const recognitionRef = useRef<any>(null);
  const baseTextRef = useRef<string>('');

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {}
        recognitionRef.current = null;
      }
    };
  }, []);

  const toggleListening = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    // 1. If currently listening, stop it cleanly
    if (isListening) {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {}
        recognitionRef.current = null;
      }
      setIsListening(false);
      return;
    }

    // 2. Check browser SpeechRecognition support
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      console.warn('SpeechRecognition is not supported in this browser.');
      return;
    }

    baseTextRef.current = currentValue || '';

    try {
      const recognition = new SpeechRecognition();
      recognitionRef.current = recognition;
      recognition.lang = 'ar-SA';
      recognition.continuous = true;
      recognition.interimResults = true;

      recognition.onstart = () => {
        setIsListening(true);
        try {
          navigator.vibrate?.(30);
        } catch {}
      };

      recognition.onresult = (event: any) => {
        let interim = '';
        let final = '';

        for (let i = 0; i < event.results.length; ++i) {
          const res = event.results[i];
          if (res.isFinal) {
            final += res[0].transcript + ' ';
          } else {
            interim += res[0].transcript;
          }
        }

        const recognizedText = (final + interim).trim();
        if (recognizedText) {
          const base = baseTextRef.current.trim();
          const combined = base ? `${base} ${recognizedText}`.trim() : recognizedText;
          onValueChange(combined);
        }
      };

      recognition.onerror = (event: any) => {
        console.warn('Speech recognition status:', event.error);
        if (event.error !== 'no-speech') {
          setIsListening(false);
        }
      };

      recognition.onend = () => {
        setIsListening(false);
        recognitionRef.current = null;
      };

      // 3. Start immediately on user click (User Gesture preservation)
      recognition.start();
    } catch (err) {
      console.error('Error starting recognition:', err);
      setIsListening(false);
      recognitionRef.current = null;
    }
  };

  return (
    <div className={`relative inline-flex items-center ${className}`}>
      <button
        type="button"
        onClick={toggleListening}
        title={isListening ? 'جاري الاستماع... انقر للإيقاف' : 'اضغط للتحدث بالمايك'}
        className={`relative flex items-center justify-center transition-all duration-150 select-none cursor-pointer focus:outline-none rounded-xl active:scale-95 ${
          size === 'icon-only'
            ? 'w-7 h-7'
            : size === 'compact'
            ? 'h-6 px-2 text-[11px] gap-1'
            : 'h-7 px-2.5 text-xs gap-1.5'
        } ${
          isListening
            ? 'bg-rose-500 hover:bg-rose-600 text-white shadow-md shadow-rose-500/30 ring-2 ring-rose-300'
            : 'bg-indigo-50/90 hover:bg-indigo-100 text-indigo-700 hover:text-indigo-800 border border-indigo-200/90 shadow-2xs'
        }`}
      >
        {isListening ? (
          <span className="relative flex items-center justify-center">
            <Mic className="w-3.5 h-3.5 animate-pulse text-white" />
            <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-white animate-ping" />
          </span>
        ) : (
          <Mic className="w-3.5 h-3.5 text-indigo-600" />
        )}

        {size !== 'icon-only' && (
          <span className="font-semibold whitespace-nowrap">
            {isListening ? 'تحدث الآن (انقر للإيقاف)' : 'تحدث'}
          </span>
        )}
      </button>
    </div>
  );
};
