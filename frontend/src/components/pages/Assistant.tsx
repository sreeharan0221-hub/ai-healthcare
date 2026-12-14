'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Globe, Mic, Volume2, Send, Bot, Sparkles, VolumeX, Wrench, ChevronDown, ChevronUp, Keyboard } from 'lucide-react';
import { cn } from '@/frontend/lib/utils';
import { logToSplunk } from '@/frontend/lib/splunk-client';
import type { AgentStep } from '@/backend/agentic/types';

interface AgentTraceMeta {
  provider: string;
  urgency: string;
  agentsInvoked: string[];
  toolsUsed: string[];
  steps: AgentStep[];
  totalDurationMs: number;
}

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  lang?: string;
  translation?: string;
  translationsByLang?: Record<string, string>;
  agentTrace?: AgentTraceMeta;
}

interface AssistantProps {
  userProfile?: {
    name: string;
    email: string;
    bloodGroup: string;
    allergies: string[];
    medications: string[];
    conditions: string[];
    onboardingComplete: boolean;
  };
}

const LANGUAGES = [
  { name: 'English', nativeName: 'English', code: 'en', badge: 'EN' },
  { name: 'Hindi', nativeName: 'हिन्दी', code: 'hi', badge: 'HI' },
  { name: 'Telugu', nativeName: 'తెలుగు', code: 'te', badge: 'TE' },
  { name: 'Tamil', nativeName: 'தமிழ்', code: 'ta', badge: 'TA' },
  { name: 'Kannada', nativeName: 'ಕನ್ನಡ', code: 'kn', badge: 'KN' },
  { name: 'Marathi', nativeName: 'मराठी', code: 'mr', badge: 'MR' },
] as const;

interface LocaleStrings {
  welcome: string;
  placeholder: string;
  languageHeading: string;
  languageSub: string;
  featuresHeading: string;
  voiceInput: string;
  voiceOutput: string;
  realtimeTranslation: string;
  assistantTitle: string;
  onlineLabel: string;
  keypadButton: string;
  standardButton: string;
  voiceTitle: string;
  voiceSub: string;
  youSaid: string;
  aiResponse: string;
  selectLanguage: string;
  tapToSpeak: string;
  speakNow: string;
  awaitingSpeech: string;
}

const UI_LOCALE: Record<string, LocaleStrings> = {
  English: {
    welcome:
      "Hello! I'm your AI Health Guard Assistant. I can help you understand your health data, translate medical terms, and answer health questions in multiple languages. How can I help you today?",
    placeholder: 'Ask about your health, medications, or symptoms...',
    languageHeading: 'Language',
    languageSub: 'Select your preferred language',
    featuresHeading: 'Features',
    voiceInput: 'Voice Input',
    voiceOutput: 'Voice Output',
    realtimeTranslation: 'Real-time Translation',
    assistantTitle: 'AI Health Guard Assistant',
    onlineLabel: 'Online',
    keypadButton: 'Rural / Keypad Mode',
    standardButton: 'Switch to Standard Chat',
    voiceTitle: 'Voice Assistant',
    voiceSub: 'Simplified, high-contrast vocal assistant for rural and elderly care.',
    youSaid: 'You Said:',
    aiResponse: 'AI Response',
    selectLanguage: 'Select Language',
    tapToSpeak: 'Tap to Speak',
    speakNow: 'Speak Now...',
    awaitingSpeech: 'Awaiting speech input...',
  },
  Hindi: {
    welcome:
      'नमस्ते! मैं आपका AI Health Guard सहायक हूँ। मैं आपके स्वास्थ्य डेटा, दवाओं और रिपोर्ट को समझने तथा आपके प्रश्नों का उत्तर देने में मदद कर सकता हूँ। आज मैं आपकी कैसे सहायता कर सकता हूँ?',
    placeholder: 'अपने स्वास्थ्य, दवाओं या लक्षणों के बारे में पूछें...',
    languageHeading: 'भाषा',
    languageSub: 'अपनी पसंदीदा भाषा चुनें',
    featuresHeading: 'सुविधाएँ',
    voiceInput: 'वॉइस इनपुट',
    voiceOutput: 'वॉइस आउटपुट',
    realtimeTranslation: 'त्वरित अनुवाद',
    assistantTitle: 'AI Health Guard सहायक',
    onlineLabel: 'ऑनलाइन',
    keypadButton: 'सरल / वॉइस मोड',
    standardButton: 'सामान्य चैट पर जाएँ',
    voiceTitle: 'वॉइस सहायक',
    voiceSub: 'ग्रामीण और वरिष्ठ देखभाल के लिए सरल उच्च-कंट्रास्ट वॉइस सहायक।',
    youSaid: 'आपने कहा:',
    aiResponse: 'AI उत्तर',
    selectLanguage: 'भाषा चुनें',
    tapToSpeak: 'बोलने के लिए दबाएँ',
    speakNow: 'अब बोलें...',
    awaitingSpeech: 'आवाज़ इनपुट की प्रतीक्षा है...',
  },
  Telugu: {
    welcome:
      'నమస్కారం! నేను మీ AI Health Guard సహాయకుడిని. మీ ఆరోగ్య వివరాలు, మందులు మరియు రిపోర్ట్‌లను అర్థం చేసుకోవడానికి నేను సహాయం చేయగలను. ఈరోజు నేను మీకు ఎలా సహాయపడగలను?',
    placeholder: 'మీ ఆరోగ్యం, మందులు లేదా లక్షణాల గురించి అడగండి...',
    languageHeading: 'భాష',
    languageSub: 'మీకు కావలసిన భాషను ఎంచుకోండి',
    featuresHeading: 'సౌకర్యాలు',
    voiceInput: 'వాయిస్ ఇన్‌పుట్',
    voiceOutput: 'వాయిస్ అవుట్‌పుట్',
    realtimeTranslation: 'తక్షణ అనువాదం',
    assistantTitle: 'AI Health Guard సహాయకుడు',
    onlineLabel: 'ఆన్‌లైన్',
    keypadButton: 'సరళ / వాయిస్ మోడ్',
    standardButton: 'సాధారణ చాట్‌కు వెళ్లండి',
    voiceTitle: 'వాయిస్ సహాయకుడు',
    voiceSub: 'గ్రామీణ మరియు వృద్ధుల సంరక్షణ కోసం సులభమైన వాయిస్ సహాయకుడు.',
    youSaid: 'మీరు చెప్పింది:',
    aiResponse: 'AI సమాధానం',
    selectLanguage: 'భాషను ఎంచుకోండి',
    tapToSpeak: 'మాట్లాడటానికి నొక్కండి',
    speakNow: 'ఇప్పుడు మాట్లాడండి...',
    awaitingSpeech: 'మాట కోసం వేచి ఉంది...',
  },
  Tamil: {
    welcome:
      'வணக்கம்! நான் உங்கள் AI Health Guard உதவியாளர். உங்கள் உடல்நலத் தரவு, மருந்துகள் மற்றும் மருத்துவ அறிக்கைகளைப் புரிந்துகொள்ள உதவ முடியும். இன்று நான் உங்களுக்கு எப்படி உதவலாம்?',
    placeholder: 'உங்கள் உடல்நலம், மருந்துகள் அல்லது அறிகுறிகளைப் பற்றி கேளுங்கள்...',
    languageHeading: 'மொழி',
    languageSub: 'உங்கள் விருப்ப மொழியைத் தேர்ந்தெடுக்கவும்',
    featuresHeading: 'அம்சங்கள்',
    voiceInput: 'குரல் உள்ளீடு',
    voiceOutput: 'குரல் வெளியீடு',
    realtimeTranslation: 'உடனடி மொழிபெயர்ப்பு',
    assistantTitle: 'AI Health Guard உதவியாளர்',
    onlineLabel: 'ஆன்லைன்',
    keypadButton: 'எளிய / குரல் முறை',
    standardButton: 'சாதாரண அரட்டைக்கு மாறு',
    voiceTitle: 'குரல் உதவியாளர்',
    voiceSub: 'கிராமப்புற மற்றும் முதியோர் பராமரிப்புக்கான எளிய குரல் உதவியாளர்.',
    youSaid: 'நீங்கள் சொன்னது:',
    aiResponse: 'AI பதில்',
    selectLanguage: 'மொழியைத் தேர்ந்தெடுக்கவும்',
    tapToSpeak: 'பேச தட்டவும்',
    speakNow: 'இப்போது பேசுங்கள்...',
    awaitingSpeech: 'குரல் உள்ளீட்டிற்காக காத்திருக்கிறது...',
  },
  Kannada: {
    welcome:
      'ನಮಸ್ಕಾರ! ನಾನು ನಿಮ್ಮ AI Health Guard ಸಹಾಯಕ. ನಿಮ್ಮ ಆರೋಗ್ಯ ಮಾಹಿತಿ, ಔಷಧಿಗಳು ಮತ್ತು ವೈದ್ಯಕೀಯ ವರದಿಗಳನ್ನು ಅರ್ಥಮಾಡಿಕೊಳ್ಳಲು ನಾನು ಸಹಾಯ ಮಾಡಬಲ್ಲೆ. ಇಂದು ನಾನು ನಿಮಗೆ ಹೇಗೆ ಸಹಾಯ ಮಾಡಲಿ?',
    placeholder: 'ನಿಮ್ಮ ಆರೋಗ್ಯ, ಔಷಧಿಗಳು ಅಥವಾ ಲಕ್ಷಣಗಳ ಬಗ್ಗೆ ಕೇಳಿ...',
    languageHeading: 'ಭಾಷೆ',
    languageSub: 'ನಿಮ್ಮ ಆದ್ಯತೆಯ ಭಾಷೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ',
    featuresHeading: 'ಸೌಲಭ್ಯಗಳು',
    voiceInput: 'ಧ್ವನಿ ಇನ್‌ಪುಟ್',
    voiceOutput: 'ಧ್ವನಿ ಔಟ್‌ಪುಟ್',
    realtimeTranslation: 'ತಕ್ಷಣದ ಅನುವಾದ',
    assistantTitle: 'AI Health Guard ಸಹಾಯಕ',
    onlineLabel: 'ಆನ್‌ಲೈನ್',
    keypadButton: 'ಸರಳ / ಧ್ವನಿ ಮೋಡ್',
    standardButton: 'ಸಾಮಾನ್ಯ ಚಾಟ್‌ಗೆ ಬದಲಾಯಿಸಿ',
    voiceTitle: 'ಧ್ವನಿ ಸಹಾಯಕ',
    voiceSub: 'ಗ್ರಾಮೀಣ ಮತ್ತು ಹಿರಿಯರ ಆರೈಕೆಗಾಗಿ ಸರಳ ಧ್ವನಿ ಸಹಾಯಕ.',
    youSaid: 'ನೀವು ಹೇಳಿದ್ದು:',
    aiResponse: 'AI ಉತ್ತರ',
    selectLanguage: 'ಭಾಷೆಯನ್ನು ಆಯ್ಕೆಮಾಡಿ',
    tapToSpeak: 'ಮಾತನಾಡಲು ಒತ್ತಿರಿ',
    speakNow: 'ಈಗ ಮಾತನಾಡಿ...',
    awaitingSpeech: 'ಧ್ವನಿಗಾಗಿ ಕಾಯುತ್ತಿದೆ...',
  },
  Marathi: {
    welcome:
      'नमस्कार! मी तुमचा AI Health Guard सहाय्यक आहे. तुमचा आरोग्य डेटा, औषधे आणि वैद्यकीय अहवाल समजून घेण्यास मी मदत करू शकतो. आज मी तुम्हाला कशी मदत करू शकतो?',
    placeholder: 'तुमच्या आरोग्याबद्दल, औषधांबद्दल किंवा लक्षणांबद्दल विचारा...',
    languageHeading: 'भाषा',
    languageSub: 'तुमची पसंतीची भाषा निवडा',
    featuresHeading: 'वैशिष्ट्ये',
    voiceInput: 'व्हॉइस इनपुट',
    voiceOutput: 'व्हॉइस आउटपुट',
    realtimeTranslation: 'त्वरित भाषांतर',
    assistantTitle: 'AI Health Guard सहाय्यक',
    onlineLabel: 'ऑनलाइन',
    keypadButton: 'सोपा / व्हॉइस मोड',
    standardButton: 'सामान्य चॅटवर जा',
    voiceTitle: 'व्हॉइस सहाय्यक',
    voiceSub: 'ग्रामीण आणि ज्येष्ठ काळजीसाठी सोपा व्हॉइस सहाय्यक.',
    youSaid: 'तुम्ही म्हणालात:',
    aiResponse: 'AI उत्तर',
    selectLanguage: 'भाषा निवडा',
    tapToSpeak: 'बोलण्यासाठी दाबा',
    speakNow: 'आता बोला...',
    awaitingSpeech: 'आवाजाची प्रतीक्षा आहे...',
  },
};

export default function Assistant({ userProfile }: AssistantProps) {
  const [selectedLang, setSelectedLang] = useState<string>('English');
  const [messages, setMessages] = useState<Message[]>([
    {
      id: '1',
      role: 'assistant',
      content: UI_LOCALE.English.welcome,
      lang: 'English'
    }
  ]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [isTranslatingChat, setIsTranslatingChat] = useState(false);
  const [keypadMode, setKeypadMode] = useState(false);
  const [expandedTraceId, setExpandedTraceId] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const languages = LANGUAGES;
  const activeLocale = UI_LOCALE[selectedLang] || UI_LOCALE.English;
  const activeLangMeta = languages.find((l) => l.name === selectedLang) || languages[0];

  const handleLanguageChange = async (langName: string) => {
    setSelectedLang(langName);
    const loc = UI_LOCALE[langName] || UI_LOCALE.English;

    const itemsToTranslate: Array<{ id: string; text: string }> = [];
    for (const m of messages) {
      if (m.role !== 'assistant' || m.id === '1') continue;
      const existingMap = m.translationsByLang || { [m.lang || 'English']: m.content };
      if (!existingMap[langName]) {
        itemsToTranslate.push({ id: m.id, text: m.content });
      }
    }

    // 1. Update welcome message and apply any already-cached translations immediately
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id === '1') {
          return { ...m, content: loc.welcome, lang: langName };
        }
        if (m.role !== 'assistant') return m;

        const existingMap = m.translationsByLang || { [m.lang || 'English']: m.content };
        const cached = existingMap[langName];
        if (cached) {
          return { ...m, content: cached, lang: langName, translationsByLang: existingMap };
        }
        return { ...m, translationsByLang: existingMap };
      })
    );

    // 2. Batch-translate any remaining visible assistant messages into the newly selected language
    if (itemsToTranslate.length === 0) return;
    setIsTranslatingChat(true);
    try {
      const res = await fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetLanguage: langName, items: itemsToTranslate }),
      });
      if (!res.ok) return;
      const json = (await res.json()) as { translations?: Record<string, string> };
      const map = json.translations || {};
      setMessages((prev) =>
        prev.map((m) => {
          const translated = map[m.id];
          if (!translated) return m;
          const nextCache = { ...(m.translationsByLang || {}), [langName]: translated };
          return {
            ...m,
            content: translated,
            lang: langName,
            translationsByLang: nextCache,
          };
        })
      );
    } catch (err) {
      console.warn('Could not translate existing chat messages:', err);
    } finally {
      setIsTranslatingChat(false);
    }
  };

  const [isListening, setIsListening] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined') {
        window.speechSynthesis.cancel();
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const startRecording = async () => {
    if (typeof window === 'undefined') return;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        const mimeType = mediaRecorder.mimeType || 'audio/webm';
        const audioBlob = new Blob(audioChunksRef.current, { type: mimeType });
        
        // Stop all microphone tracks to release the hardware indicator
        stream.getTracks().forEach(track => track.stop());

        setIsListening(false);
        if (audioBlob.size < 200) {
          return;
        }
        setIsTyping(true); // Show typing animation while transcribing

        try {
          const currentLang = languages.find(l => l.name === selectedLang);
          const langCode = currentLang ? currentLang.code : 'en';
          const ext = mimeType.includes('mp4') ? 'mp4' : mimeType.includes('ogg') ? 'ogg' : 'webm';

          const formData = new FormData();
          formData.append('file', audioBlob, `voice.${ext}`);
          formData.append('language', langCode);

          const response = await fetch('/api/stt', {
            method: 'POST',
            body: formData,
          });

          const data = (await response.json().catch(() => ({}))) as { text?: string; error?: string };
          if (!response.ok) {
            console.warn('Transcription request failed:', data.error || response.status);
            alert(data.error || 'Could not transcribe audio. Please check your Gemini API key configuration.');
            return;
          }

          if (data.text) {
            setInput(prev => prev + (prev ? ' ' : '') + data.text);
          }
        } catch (err) {
          console.warn('Transcription error:', err);
          alert('Could not transcribe audio. Please check your Gemini API key configuration.');
        } finally {
          setIsTyping(false);
        }
      };

      mediaRecorder.start();
      setIsListening(true);
    } catch (err) {
      console.error('Microphone access error:', err);
      alert('Could not access microphone. Please check browser permissions.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const toggleListening = () => {
    if (isListening) {
      stopRecording();
    } else {
      startRecording();
    }
  };

  const speakMessage = async (msgId: string, text: string, langName: string) => {
    if (typeof window === 'undefined') return;

    // If already speaking this message, pause and clear it
    if (speakingMsgId === msgId) {
      if (activeAudioRef.current) {
        activeAudioRef.current.pause();
        activeAudioRef.current = null;
      }
      setSpeakingMsgId(null);
      return;
    }

    // Stop any active audio playback
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current = null;
    }
    setSpeakingMsgId(null);

    // Use built-in browser Web Speech API (no OpenAI API key required)
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const cleanText = text.replace(/[*#_\-`]/g, '');
      const utterance = new SpeechSynthesisUtterance(cleanText);

      const langMap: { [key: string]: string } = {
        'English': 'en-US',
        'Hindi': 'hi-IN',
        'Telugu': 'te-IN',
        'Tamil': 'ta-IN',
        'Kannada': 'kn-IN',
        'Marathi': 'mr-IN',
      };
      utterance.lang = langMap[langName] || 'en-US';

      setSpeakingMsgId(msgId);

      utterance.onend = () => {
        setSpeakingMsgId(null);
        activeAudioRef.current = null;
      };
      utterance.onerror = () => {
        setSpeakingMsgId(null);
        activeAudioRef.current = null;
      };

      window.speechSynthesis.speak(utterance);

      activeAudioRef.current = {
        pause: () => window.speechSynthesis.cancel()
      } as unknown as HTMLAudioElement;
    } else {
      alert('Speech synthesis is not supported in this browser.');
    }
  };

  const sendMessage = async () => {
    if (!input.trim() || isTyping) return;
    const queryText = input;
    const userMsg: Message = { id: Date.now().toString(), role: 'user', content: queryText, lang: selectedLang };
    const updatedMessages = [...messages, userMsg];
    setMessages(updatedMessages);
    setInput('');
    setIsTyping(true);

    const startTime = Date.now();

    // Log user query to Splunk HEC
    logToSplunk('chat_interaction', {
      action: 'user_message_sent',
      contentLength: queryText.length,
      language: selectedLang,
      conversationLength: updatedMessages.length
    }, { severity: 'Info' });

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messages: updatedMessages.map(m => ({ role: m.role, content: m.content })),
          language: selectedLang,
          userProfile
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to get response');
      }

      const data = await response.json();
      const latencyMs = Date.now() - startTime;

      // Sync client-side actions returned by the Agentic Orchestrator (e.g. booked appointments)
      if (typeof window !== 'undefined' && Array.isArray(data.clientActions)) {
        for (const action of data.clientActions) {
          if (action.type === 'BOOK_APPOINTMENT' && action.payload?.appointment) {
            const email = action.payload.email || userProfile?.email || 'guest@healthtwin.ai';
            const key = `healthtwin_db_appointments_${email}`;
            try {
              const existing = JSON.parse(localStorage.getItem(key) || '[]');
              localStorage.setItem(key, JSON.stringify([...existing, action.payload.appointment]));
            } catch {
              // ignore storage errors
            }
          }
        }
      }
      
      const displayText =
        selectedLang !== 'English' && data.translation ? data.translation : data.content;
      const assistantMsg: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: displayText,
        lang: selectedLang,
        translationsByLang: {
          [selectedLang]: displayText,
          ...(data.content && selectedLang !== 'English' ? { English: data.content } : {}),
        },
        translation:
          selectedLang !== 'English' && data.translation && data.translation !== data.content
            ? data.translation
            : undefined,
        agentTrace: data.agentTrace
      };
      
      // Log assistant response to Splunk HEC
      logToSplunk('chat_interaction', {
        action: 'assistant_response_received',
        latencyMs,
        language: selectedLang,
        hasTranslation: !!assistantMsg.translation,
        contentLength: data.content.length,
        status: 'success'
      }, { severity: 'Success' });

      setMessages(prev => [...prev, assistantMsg]);
    } catch (error: unknown) {
      console.error(error);
      const latencyMs = Date.now() - startTime;
      const errMsg = error instanceof Error ? error.message : String(error);
      
      // Log failure to Splunk HEC
      logToSplunk('chat_interaction', {
        action: 'assistant_response_received',
        latencyMs,
        language: selectedLang,
        status: 'error',
        error: errMsg
      }, { severity: 'High' });

      const assistantMsg: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: 'Error: Could not connect to the AI Assistant service. Please check your API key configuration in your environment variables.',
        lang: 'English'
      };
      setMessages(prev => [...prev, assistantMsg]);
    } finally {
      setIsTyping(false);
    }
  };

  if (keypadMode) {
    const lastAssistantMsg = [...messages].reverse().find(m => m.role === 'assistant');
    const lastUserMsg = [...messages].reverse().find(m => m.role === 'user');
    
    return (
      <div lang={activeLangMeta.code} className="glass-panel p-6 rounded-2xl flex flex-col justify-between space-y-6 min-h-[500px]">
        {/* Header */}
        <div className="flex justify-between items-center border-b border-white/5 pb-3">
          <div>
            <h3 className="text-lg font-display font-extrabold text-white flex items-center gap-2">
              <Mic className="w-5 h-5 text-marigold" />
              {activeLocale.voiceTitle}
            </h3>
            <p className="text-xs text-slate-400 mt-1">{activeLocale.voiceSub}</p>
          </div>
          <button
            onClick={() => setKeypadMode(false)}
            className="px-4 py-2 bg-white/10 hover:bg-white/15 border border-white/20 rounded-xl text-xs font-bold text-white transition"
          >
            {activeLocale.standardButton}
          </button>
        </div>

        {/* Big Text Display Screen */}
        <div className="flex-1 bg-slate-950 p-6 rounded-xl border border-white/5 space-y-5 overflow-y-auto">
          {lastUserMsg && (
            <div className="space-y-1">
              <span className="text-[10px] text-slate-500 uppercase tracking-widest font-mono font-bold">{activeLocale.youSaid}</span>
              <p className="text-base text-slate-300 font-bold">{lastUserMsg.content}</p>
            </div>
          )}

          <div className="space-y-2 pt-2 border-t border-white/5">
            <span className="text-[10px] text-medical-teal uppercase tracking-widest font-mono font-bold">
              {activeLocale.aiResponse} ({activeLangMeta.nativeName}):
            </span>
            <p className="text-lg text-white font-extrabold leading-relaxed">
              {lastAssistantMsg ? (lastAssistantMsg.translation && selectedLang !== 'English' ? lastAssistantMsg.translation : lastAssistantMsg.content) : activeLocale.awaitingSpeech}
            </p>
          </div>
        </div>

        {/* Language Selection Grid */}
        <div className="space-y-2">
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-widest">{activeLocale.selectLanguage}</p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {languages.map((lang) => (
              <button
                key={lang.code}
                type="button"
                onClick={() => handleLanguageChange(lang.name)}
                className={cn(
                  "py-3.5 px-3 rounded-xl border text-sm font-bold flex flex-col items-center justify-center gap-1 transition-all duration-200 cursor-pointer",
                  selectedLang === lang.name
                    ? 'border-marigold bg-marigold-soft text-aubergine-deep shadow-sm'
                    : 'border-aubergine-deep/12 bg-white/70 text-aubergine-muted hover:border-marigold/40'
                )}
              >
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-aubergine-deep/10 text-aubergine-deep">{lang.badge}</span>
                <span>{lang.name}</span>
                {lang.nativeName !== lang.name && (
                  <span className="text-[11px] text-aubergine-muted font-normal">{lang.nativeName}</span>
                )}
              </button>
            ))}
          </div>
        </div>

        {/* Large Speaking Controls */}
        <div className="flex gap-4 items-center">
          <button
            onClick={toggleListening}
            className={cn(
              "flex-1 py-6 rounded-2xl border text-lg font-extrabold flex items-center justify-center gap-3 transition-all duration-300",
              isListening
                ? 'bg-rose-600 border-rose-500 text-white animate-pulse shadow-[0_0_30px_rgba(225,29,72,0.4)]'
                : 'bg-white/5 border-white/10 hover:bg-white/10 text-medical-blue shadow-lg hover:scale-101'
            )}
          >
            <Mic className="w-6 h-6" />
            {isListening ? activeLocale.speakNow : activeLocale.tapToSpeak}
          </button>

          {lastAssistantMsg && (
            <button
              onClick={() => speakMessage(lastAssistantMsg.id, lastAssistantMsg.translation && selectedLang !== 'English' ? lastAssistantMsg.translation : lastAssistantMsg.content, selectedLang)}
              className={cn(
                "p-5 rounded-2xl border transition-all duration-300",
                speakingMsgId === lastAssistantMsg.id
                  ? 'bg-rose-500/20 border-rose-500/30 text-rose-400'
                  : 'bg-white/5 border-white/10 hover:bg-white/10 text-medical-teal'
              )}
              title="Read Aloud"
            >
              {speakingMsgId === lastAssistantMsg.id ? <VolumeX className="w-6 h-6" /> : <Volume2 className="w-6 h-6" />}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div lang={activeLangMeta.code} className="grid grid-cols-1 lg:grid-cols-4 gap-6 h-[calc(100vh-220px)] min-h-[500px]">
      {/* Language Selector Sidebar */}
      <div className="glass-panel p-6 rounded-2xl space-y-5 lg:col-span-1">
        <div>
          <h3 className="text-sm font-display font-bold text-white uppercase tracking-wider">{activeLocale.languageHeading}</h3>
          <p className="text-[10px] text-slate-500 mt-0.5">{activeLocale.languageSub}</p>
        </div>
        <div className="space-y-2">
          {languages.map((lang) => {
            const isSelected = selectedLang === lang.name;
            return (
              <button
                key={lang.code}
                type="button"
                onClick={() => handleLanguageChange(lang.name)}
                className={cn(
                  "w-full text-left px-3 py-2.5 rounded-xl border flex items-center justify-between gap-3 text-sm transition duration-200 cursor-pointer",
                  isSelected
                    ? 'border-marigold/45 bg-marigold-soft/75 shadow-xs'
                    : 'border-aubergine-deep/10 bg-white/60 hover:border-marigold/35 hover:bg-white/85'
                )}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className={cn(
                    "w-7 h-7 rounded-lg text-[10px] font-mono font-bold flex items-center justify-center shrink-0 border",
                    isSelected
                      ? 'bg-marigold-bright text-aubergine-deep border-marigold/40'
                      : 'bg-ice-silver-soft text-aubergine border-aubergine-deep/10'
                  )}>
                    {lang.badge}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-aubergine-deep leading-tight">{lang.name}</p>
                    {lang.nativeName !== lang.name && (
                      <p className="text-[11px] text-aubergine-muted leading-tight mt-0.5">{lang.nativeName}</p>
                    )}
                  </div>
                </div>
                {isSelected && <span className="w-2 h-2 rounded-full bg-marigold shrink-0" />}
              </button>
            );
          })}
        </div>
        <div className="pt-4 border-t border-white/5 space-y-2">
          <p className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">{activeLocale.featuresHeading}</p>
          <div className="space-y-1.5 text-[11px] text-slate-400">
            <p className="flex items-center gap-1.5"><Mic className="w-3 h-3 text-medical-blue" /> {activeLocale.voiceInput}</p>
            <p className="flex items-center gap-1.5"><Volume2 className="w-3 h-3 text-medical-teal" /> {activeLocale.voiceOutput}</p>
            <p className="flex items-center gap-1.5"><Globe className="w-3 h-3 text-medical-blue" /> {activeLocale.realtimeTranslation}</p>
          </div>
        </div>
      </div>

      {/* Chat Interface */}
      <div className="glass-panel rounded-2xl lg:col-span-3 flex flex-col overflow-hidden">
        {/* Chat Header */}
        <div className="p-4 border-b border-white/5 flex items-center justify-between bg-slate-950/60">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-medical-blue/20 border border-medical-blue/30 flex items-center justify-center">
              <Bot className="w-4 h-4 text-medical-blue" />
            </div>
            <div>
              <h4 className="text-sm font-semibold text-white">{activeLocale.assistantTitle}</h4>
              <span className="text-[10px] text-emerald-400 flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                {isTranslatingChat
                  ? `Translating (${activeLangMeta.nativeName})...`
                  : `${activeLocale.onlineLabel} · ${activeLangMeta.nativeName}`}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setKeypadMode(!keypadMode)}
              className={cn(
                "px-3 py-1.5 rounded-xl border text-[10px] font-bold transition-all duration-300 flex items-center gap-1.5 cursor-pointer",
                keypadMode
                  ? 'bg-amber-500/20 text-amber-400 border-amber-500/30'
                  : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'
              )}
            >
              <Keyboard className="w-3.5 h-3.5" />
              {keypadMode ? activeLocale.standardButton : activeLocale.keypadButton}
            </button>
            <Sparkles className="w-4 h-4 text-medical-teal" />
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.map((msg) => (
            <div key={msg.id} className={cn("flex", msg.role === 'user' ? 'justify-end' : 'justify-start')}>
              <div className={cn(
                "max-w-[80%] p-3.5 rounded-2xl text-xs leading-relaxed relative group",
                msg.role === 'user'
                  ? 'bg-medical-blue/20 border border-medical-blue/30 text-white rounded-br-sm'
                  : 'bg-white/5 border-white/5 text-slate-300 rounded-bl-sm'
              )}>
                <div className={cn(msg.role === 'assistant' && "pr-6 whitespace-pre-wrap")}>
                  <p>{msg.content}</p>
                </div>

                {msg.role === 'assistant' && msg.agentTrace && msg.agentTrace.steps?.length > 0 && (
                  <div className="mt-2.5 pt-2 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => setExpandedTraceId(expandedTraceId === msg.id ? null : msg.id)}
                      className="flex items-center gap-1.5 text-[10px] font-mono text-medical-teal hover:text-white transition"
                    >
                      <Wrench className="w-3 h-3" />
                      <span>
                        Agentic Trace: {msg.agentTrace.steps.length} steps · {msg.agentTrace.toolsUsed.length} tools ({msg.agentTrace.totalDurationMs}ms)
                      </span>
                      {expandedTraceId === msg.id ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                    </button>
                    {expandedTraceId === msg.id && (
                      <div className="mt-2 space-y-1.5 bg-slate-950/70 border border-white/5 rounded-lg p-2.5 font-mono text-[10px]">
                        <div className="text-slate-400">
                          Provider: <span className="text-white">{msg.agentTrace.provider}</span> · Agents: <span className="text-medical-blue">{msg.agentTrace.agentsInvoked.join(', ')}</span>
                        </div>
                        {msg.agentTrace.steps.map((step) => (
                          <div key={step.stepNumber} className="text-slate-300 border-t border-white/5 pt-1">
                            <span className="text-medical-teal">#{step.stepNumber} [{step.agentName}]</span>{' '}
                            {step.toolName ? `-> ${step.toolName} (${step.durationMs}ms)` : `-> ${step.phase}`}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                
                {msg.role === 'assistant' && (
                  <button 
                    onClick={() => speakMessage(msg.id, msg.translation && selectedLang !== 'English' ? msg.translation : msg.content, selectedLang)}
                    className="absolute top-2 right-2 p-1 rounded-lg bg-white/5 border border-white/5 hover:bg-white/10 transition text-medical-teal opacity-40 hover:opacity-100 group-hover:opacity-100"
                    title={speakingMsgId === msg.id ? "Stop Speaking" : "Read Aloud"}
                  >
                    {speakingMsgId === msg.id ? (
                      <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}

                {msg.translation && msg.translation !== 'null' && msg.translation !== 'undefined' && msg.translation !== msg.content && selectedLang !== 'English' && (
                  <div className="mt-2.5 pt-2.5 border-t border-white/10">
                    <span className="text-[9px] text-medical-teal font-mono uppercase tracking-wider">Translation ({selectedLang})</span>
                    <p className="text-slate-400 mt-1">{msg.translation}</p>
                  </div>
                )}
              </div>
            </div>
          ))}
          {isTyping && (
            <div className="flex justify-start">
              <div className="bg-white/5 border border-white/5 rounded-2xl rounded-bl-sm p-3.5 text-xs text-slate-400 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-medical-blue animate-bounce" style={{ animationDelay: '0ms' }} />
                <span className="w-1.5 h-1.5 rounded-full bg-medical-blue animate-bounce" style={{ animationDelay: '150ms' }} />
                <span className="w-1.5 h-1.5 rounded-full bg-medical-blue animate-bounce" style={{ animationDelay: '300ms' }} />
              </div>
            </div>
          )}
          <div ref={chatEndRef} />
        </div>

        {/* Input Bar */}
        <div className="p-4 border-t border-white/5 bg-slate-950/60">
          <div className="flex items-center gap-2.5">
            <button 
              onClick={toggleListening}
              className={cn(
                "p-2.5 rounded-xl border transition",
                isListening 
                  ? "bg-rose-500/20 border-rose-500/30 text-rose-400 animate-pulse" 
                  : "bg-white/5 border-white/10 hover:bg-white/10 text-medical-blue"
              )}
              title={isListening ? "Listening... Click to Stop" : "Speak to Input"}
            >
              <Mic className="w-4 h-4" />
            </button>
            <input
              type="text"
              lang={activeLangMeta.code}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && sendMessage()}
              placeholder={activeLocale.placeholder}
              className="glass-input flex-1 px-4 py-2.5 text-xs"
            />
            <button
              onClick={sendMessage}
              disabled={!input.trim()}
              className="p-2.5 rounded-xl bg-medical-blue/20 border border-medical-blue/30 hover:bg-medical-blue/30 transition text-medical-blue disabled:opacity-30"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
