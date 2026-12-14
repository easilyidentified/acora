import React from 'react';

// 선 아이콘 (이모지 대신). 24 격자, currentColor 선 1.6 (시안 v2)
const I = ({ size = 14, className = '', children }) => (
  <svg data-k="ic" className={`block shrink-0 ${className}`} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
export const IconPlus = (p) => <I {...p}><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></I>;
export const IconX = (p) => <I {...p}><line x1="6" y1="6" x2="18" y2="18" /><line x1="18" y1="6" x2="6" y2="18" /></I>;
export const IconRefresh = (p) => <I {...p}><path d="M20 11a8 8 0 1 0-2.3 5.7" /><polyline points="20 4 20 11 13 11" /></I>;
export const IconMore = (p) => <I {...p}><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></I>;
export const IconOpen = (p) => <I {...p}><path d="M14 4h6v6" /><line x1="20" y1="4" x2="11" y2="13" /><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></I>;
export const IconSend = (p) => <I {...p}><line x1="12" y1="19" x2="12" y2="5" /><polyline points="6 11 12 5 18 11" /></I>;
export const IconCheck = (p) => <I {...p}><polyline points="5 12 10 17 19 7" /></I>;
export const IconStop = (p) => <I {...p}><rect x="7" y="7" width="10" height="10" rx="1" /></I>;
// 노드 종류 아이콘 (Workflow·연결 편집)
export const IconPlay = (p) => <I {...p}><polygon points="7 5 19 12 7 19 7 5" /></I>;
export const IconCalendar = (p) => <I {...p}><rect x="4" y="5" width="16" height="15" rx="2.5" /><line x1="4" y1="10" x2="20" y2="10" /><line x1="8.5" y1="3" x2="8.5" y2="7" /><line x1="15.5" y1="3" x2="15.5" y2="7" /></I>;
export const IconClock = (p) => <I {...p}><circle cx="12" cy="12" r="8" /><polyline points="12 8 12 12 15 14" /></I>;
export const IconDownload = (p) => <I {...p}><path d="M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4" /><polyline points="8 11 12 15 16 11" /><line x1="12" y1="4" x2="12" y2="15" /></I>;
export const IconShuffle = (p) => <I {...p}><polyline points="16 4 20 4 20 8" /><line x1="4" y1="20" x2="20" y2="4" /><polyline points="20 16 20 20 16 20" /><line x1="15" y1="15" x2="20" y2="20" /><line x1="4" y1="4" x2="9" y2="9" /></I>;
export const IconBranch = (p) => <I {...p}><circle cx="6" cy="6" r="2" /><circle cx="6" cy="18" r="2" /><circle cx="18" cy="8" r="2" /><path d="M6 8v8" /><path d="M18 10a6 6 0 0 1-6 6H8" /></I>;
export const IconSpark = (p) => <I {...p}><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" /><path d="M19 16l.7 1.8 1.8.7-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7z" /></I>;
export const IconChart = (p) => <I {...p}><rect x="4" y="4" width="16" height="16" rx="1" /><line x1="8" y1="16" x2="8" y2="12" /><line x1="12" y1="16" x2="12" y2="8" /><line x1="16" y1="16" x2="16" y2="11" /></I>;
export const IconFile = (p) => <I {...p}><path d="M14 3H7a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V7z" /><polyline points="14 3 14 7 18 7" /></I>;
export const IconBell = (p) => <I {...p}><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" /><path d="M10 20a2 2 0 0 0 4 0" /></I>;
export const IconBox = (p) => <I {...p}><rect x="4" y="4" width="16" height="16" rx="1" /><line x1="4" y1="10" x2="20" y2="10" /></I>;
export const IconMinus = (p) => <I {...p}><line x1="5" y1="12" x2="19" y2="12" /></I>;
export const IconEye = (p) => <I {...p}><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></I>;
export const IconFit = (p) => <I {...p}><polyline points="4 9 4 4 9 4" /><polyline points="15 4 20 4 20 9" /><polyline points="20 15 20 20 15 20" /><polyline points="9 20 4 20 4 15" /></I>;
export const IconFitView = (p) => <I {...p}><path d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4" /><circle cx="12" cy="12" r="2.5" /></I>; // 맞춤 = 노드가 다 보이게 (12-02 T3b, 가운데 점 = 전체 화면 ↙↗와 구분)
// 답변 형식 말풍선 (12-02 T7): 그냥 답변하기 · 짧게 답변하기 · 답변 생략하기
export const IconAnswer = (p) => <I {...p}><path d="M4 5h16v11H9l-5 4z" /><path d="M8 9h8M8 12h5" /></I>;
export const IconAnswerShort = (p) => <I {...p}><path d="M4 5h16v11H9l-5 4z" /><path d="M8 10.5h5" /></I>;
export const IconCopy = (p) => <I {...p}><rect x="9" y="9" width="11" height="11" rx="1" /><path d="M5 15V5a1 1 0 0 1 1-1h10" /></I>;
export const IconTrash = (p) => <I {...p}><polyline points="4 7 20 7" /><path d="M9 7V4h6v3" /><path d="M6 7l1 13h10l1-13" /></I>;
// 노드 상세 칸: 받은 것(→|) · 내놓은 것(|→)
export const IconInto = (p) => <I {...p}><line x1="4" y1="12" x2="15" y2="12" /><polyline points="11 8 15 12 11 16" /><line x1="20" y1="5" x2="20" y2="19" /></I>;
export const IconOutOf = (p) => <I {...p}><line x1="4" y1="5" x2="4" y2="19" /><line x1="9" y1="12" x2="20" y2="12" /><polyline points="16 8 20 12 16 16" /></I>;
export const IconTable = (p) => <I {...p}><rect x="4" y="5" width="16" height="14" rx="1" /><line x1="4" y1="10" x2="20" y2="10" /><line x1="10" y1="10" x2="10" y2="19" /></I>;
export const IconGlobe = (p) => <I {...p}><circle cx="12" cy="12" r="8" /><line x1="4" y1="12" x2="20" y2="12" /><path d="M12 4a12 12 0 0 1 0 16a12 12 0 0 1 0-16z" /></I>;
export const IconSearch = (p) => <I {...p}><circle cx="11" cy="11" r="6" /><line x1="15.5" y1="15.5" x2="20" y2="20" /></I>;
export const IconTerminal = (p) => <I {...p}><rect x="3" y="4.5" width="18" height="15" rx="2" /><polyline points="7 10 10 12.5 7 15" /><line x1="12" y1="15" x2="16" y2="15" /></I>;
export const IconCode = (p) => <I {...p}><polyline points="8 7 3 12 8 17" /><polyline points="16 7 21 12 16 17" /></I>;
// 왼쪽 탐색 (시안 v2)
export const IconBack = (p) => <I {...p}><line x1="19" y1="12" x2="5" y2="12" /><polyline points="11 6 5 12 11 18" /></I>;
export const IconFwd = (p) => <I {...p}><line x1="5" y1="12" x2="19" y2="12" /><polyline points="13 6 19 12 13 18" /></I>;
export const IconSidebar = (p) => <I {...p}><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><line x1="9.5" y1="4.5" x2="9.5" y2="19.5" /></I>; // 메뉴 접기·펼치기 (12-01)
export const IconChevron = (p) => <I {...p}><polyline points="9 6 15 12 9 18" /></I>;
export const IconChat = (p) => <I {...p}><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" /></I>;
export const IconGrid = (p) => <I {...p}><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" /></I>;
export const IconFlow = (p) => <I {...p}><rect x="3" y="4" width="6" height="5" rx="1.5" /><rect x="15" y="15" width="6" height="5" rx="1.5" /><path d="M6 9v3a3 3 0 0 0 3 3h6" /></I>;
export const IconFolder = (p) => <I {...p}><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></I>;
export const IconGear = (p) => <I {...p}><circle cx="12" cy="12" r="3" /><path d="M12 2.5v3M12 18.5v3M4.2 6.2l2.1 2.1M17.7 15.7l2.1 2.1M2.5 12h3M18.5 12h3M4.2 17.8l2.1-2.1M17.7 8.3l2.1-2.1" /></I>;
export const IconDots = (p) => <I {...p}><circle cx="5" cy="12" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="19" cy="12" r="1" /></I>;
export const IconDotsV = (p) => <I {...p}><circle cx="12" cy="5" r="1" /><circle cx="12" cy="12" r="1" /><circle cx="12" cy="19" r="1" /></I>;
export const IconAgent = (p) => <I {...p}><rect x="5" y="7" width="14" height="12" rx="3" /><line x1="12" y1="3.5" x2="12" y2="7" /><circle cx="9.5" cy="13" r="1" /><circle cx="14.5" cy="13" r="1" /></I>;
export const IconUpDown = (p) => <I {...p}><polyline points="8 9 12 5 16 9" /><polyline points="8 15 12 19 16 15" /></I>;
// 고정(pin) · 다른 agent로 옮기기
export const IconPin = (p) => <I {...p}><path d="M9 4h6l-1 5 3 3v2H7v-2l3-3z" /><line x1="12" y1="14" x2="12" y2="20" /></I>;
export const IconMove = (p) => <I {...p}><path d="M14 4h5a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-5" /><line x1="4" y1="12" x2="15" y2="12" /><polyline points="11 8 15 12 11 16" /></I>;
// 승인 메시지 (ApprovalCard): 방패 · 경고 삼각형
export const IconLock = (p) => <I {...p}><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></I>;
export const IconShield = (p) => <I {...p}><path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6z" /><polyline points="9 12 11 14 15 10" /></I>;
export const IconAlert = (p) => <I {...p}><path d="M12 4l9 16H3z" /><line x1="12" y1="10" x2="12" y2="14" /><line x1="12" y1="17" x2="12" y2="17.01" /></I>;
export const IconKeyboard = (p) => <I {...p}><rect x="2.5" y="6" width="19" height="12" rx="2" /><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10" /></I>; // 11-27 입력칸: workflow → 글
export const IconMic = (p) => <I {...p}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0" /><line x1="12" y1="18" x2="12" y2="21" /></I>;
export const IconClip = (p) => <I {...p}><path d="M21 12l-8.5 8.5a5 5 0 0 1-7-7L14 5a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 8" /></I>;
export const IconSlash = (p) => <I {...p}><line x1="15" y1="4" x2="9" y2="20" /></I>;
export const IconFlag = (p) => <I {...p}><path d="M6 21V4" /><path d="M6 4h11l-2 4 2 4H6" /></I>; // 확인 지점 (11-26)
export const IconPause = (p) => <I {...p}><line x1="9" y1="6" x2="9" y2="18" /><line x1="15" y1="6" x2="15" y2="18" /></I>;
export const IconUp = (p) => <I {...p}><polyline points="6 15 12 9 18 15" /></I>;
export const IconList = (p) => <I {...p}><line x1="9" y1="6" x2="20" y2="6" /><line x1="9" y1="12" x2="20" y2="12" /><line x1="9" y1="18" x2="20" y2="18" /><circle cx="4.5" cy="6" r=".8" /><circle cx="4.5" cy="12" r=".8" /><circle cx="4.5" cy="18" r=".8" /></I>;
export const IconPlug = (p) => <I {...p}><line x1="9" y1="3.5" x2="9" y2="8" /><line x1="15" y1="3.5" x2="15" y2="8" /><path d="M6 8h12v3a6 6 0 0 1-12 0z" /><line x1="12" y1="17" x2="12" y2="20.5" /></I>;
export const IconCompass = (p) => <I {...p}><circle cx="12" cy="12" r="9" /><path d="M15.5 8.5l-2 5-5 2 2-5z" /></I>; // Workflows (11-27)
export const IconStar = (p) => <I {...p}><path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9 6.8 19.7l1-5.9L3.5 9.7l5.9-.8z" /></I>; // GitHub 별 (Community skill)
export const IconBookmark = (p) => <I {...p}><path d="M6 3h12v18l-6-4-6 4z" /></I>; // Save = 고정
export const IconExpand = (p) => <I {...p}><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" /></I>;
export const IconHeart = (p) => <I {...p}><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" /></I>; // Community 좋아요
export const IconUpload = (p) => <I {...p}><path d="M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4" /><polyline points="8 9 12 5 16 9" /><line x1="12" y1="5" x2="12" y2="16" /></I>;
export const IconBulb = (p) => <I {...p}><path d="M9 17h6" /><path d="M10 20.5h4" /><path d="M12 3.5a5.5 5.5 0 0 0-3.3 9.9c.8.6 1.3 1.5 1.3 2.4V17h4v-1.2c0-.9.5-1.8 1.3-2.4A5.5 5.5 0 0 0 12 3.5z" /></I>; // 단축키 목록 (11-29 Track I)
export const IconChevronL = (p) => <I {...p}><polyline points="15 6 9 12 15 18" /></I>;
export const IconReturn = (p) => <I {...p}><polyline points="9 14 4 9 9 4" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></I>; // 목록 보기: 되돌아가는 반복 ↩
// 오른쪽 패널 열고 닫기 (채팅 옆 패널, 12-01 E 시안)
export const IconPanelR = (p) => <I {...p}><rect x="3" y="4" width="18" height="16" rx="2" /><line x1="15" y1="4" x2="15" y2="20" /></I>;
// 설정 창 범주 (v3 S1): 계정 · 화면 · 정보 · 스포이트(강조색 직접 고르기)
export const IconUser = (p) => <I {...p}><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></I>;
export const IconContrast = (p) => <I {...p}><circle cx="12" cy="12" r="9" /><path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor" /></I>;
export const IconInfo = (p) => <I {...p}><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7h.01" /></I>;
export const IconPipette = (p) => <I {...p}><path d="m14 7 3 3M5 19l2-.5L18 7.5a2.1 2.1 0 0 0-3-3L4 15.5z" /></I>;
// 작업 폴더 칸·보기 창 (12-02 F7·F9): 파일 종류 · 크게 보기 되돌리기
export const IconImage = (p) => <I {...p}><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="M20.5 16l-5-5-9 8.5" /></I>;
export const IconMusic = (p) => <I {...p}><path d="M9 18V6l11-2v12" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="17.5" cy="16" r="2.5" /></I>;
export const IconShrink = (p) => <I {...p}><path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7" /></I>;
export const IconReveal = (p) => <I {...p}><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><path d="M12 16v-5M9.5 13.5 12 11l2.5 2.5" /></I>;
export const IconSpeaker = (p) => <I {...p}><path d="M11 5 6 9H3v6h3l5 4z" /><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" /></I>;
// md 편집기 툴바 (v7 W13, 시안 1-1): 글자 · 구조 · 블록 · 넣기 (표·코드·이미지·첨부·workflow는 위의 IconTable·IconCode·IconImage·IconClip·IconFlow)
export const IconBold = (p) => <I {...p}><path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z" /></I>;
export const IconItalic = (p) => <I {...p}><path d="M10 5h8M6 19h8M14 5l-4 14" /></I>;
export const IconUnderline = (p) => <I {...p}><path d="M7 4v7a5 5 0 0 0 10 0V4M5 20h14" /></I>;
export const IconStrike = (p) => <I {...p}><path d="M5 12h14M16 7a4 3 0 0 0-4-2c-2.5 0-4 1.3-4 3 0 3.5 8 2.5 8 6.5 0 1.7-1.6 3.5-4.5 3.5A5 4 0 0 1 7 16" /></I>;
export const IconHeading = (p) => <I {...p}><path d="M6 5v14M18 5v14M6 12h12" /></I>;
export const IconNumList = (p) => <I {...p}><path d="M10 6h10M10 12h10M10 18h10M4 4.5h1.5V9M4 9h3M4 14.5a1.5 1.5 0 0 1 3 0c0 1.5-3 2-3 4h3" /></I>;
export const IconTaskList = (p) => <I {...p}><path d="M4 5h5v5H4zM5.5 7.5l1 1 1.5-2M12 7.5h8M4 14h5v5H4zM12 16.5h8" /></I>;
export const IconQuote = (p) => <I {...p}><path d="M5 5v14M10 8h9M10 12h9M10 16h6" /></I>;
export const IconRule = (p) => <I {...p}><path d="M4 12h16M7 7h10M7 17h10" /></I>;
export const IconCodeBlock = (p) => <I {...p}><path d="M4 5h16v14H4zM9 10l-2 2 2 2M15 10l2 2-2 2" /></I>;
export const IconHtml = (p) => <I {...p}><path d="M4 5h16v14H4zM4 9h16M7 7h.01M9.5 7h.01M10 13l-2 2 2 2M14 13l2 2-2 2" /></I>;
export const IconLink = (p) => <I {...p}><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></I>;
export const IconPencil = (p) => <I {...p}><path d="M4 20h4L19 9l-4-4L4 16z" /></I>;
