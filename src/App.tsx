import React, { useState, useEffect, useRef } from 'react';
import { 
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend, LineChart, Line 
} from 'recharts';
import { 
  Bot, FileText, AlertTriangle, ShieldCheck, CheckCircle2, XCircle, Search, Upload, Filter, UserCheck, 
  ArrowUpRight, RefreshCw, Layers, History, Scale, Building2, Send, ChevronRight, Eye, Info, PlusCircle, Check
} from 'lucide-react';

// --- DONNÉES DE DÉMONSTRATION (maquette illustrative) ---
// Seule l'alerte ALT-001 provient d'un document réel : MINFI, rapport d'exécution du budget
// à fin juin 2024, pp. 9-10, tableau 2. Tous les autres chiffres sont fictifs.
type Role = 'Administrateur' | 'Rapporteur' | 'Membre Commission';
type AlertStatus = 'À vérifier' | 'Vérifiée' | 'Retenue pour la commission' | 'Suite décidée' | 'Sans suite' | 'Non retenue';
interface AlertItem {
  id: string; document: string; section: string; ministry: string; type: string;
  priority: 'Informative' | 'Vigilance' | 'Prioritaire'; rule: string; calc: string;
  description: string; status: AlertStatus; detectedAt: string; demo: boolean;
}

const ROLE_LABELS: Record<Role, string> = {
  Administrateur: 'Administrateur parlementaire',
  Rapporteur: 'Rapporteur de la commission',
  'Membre Commission': 'Membre de la commission'
};

// Circuit du mémoire : le système signale, l'administrateur vérifie, le rapporteur apprécie, la commission décide.
const WORKFLOW: Record<string, { role: Role; actions: { label: string; to: AlertStatus; positive: boolean }[] }> = {
  'À vérifier': { role: 'Administrateur', actions: [
    { label: 'Marquer comme vérifiée', to: 'Vérifiée', positive: true },
    { label: 'Non retenue', to: 'Non retenue', positive: false }] },
  'Vérifiée': { role: 'Rapporteur', actions: [
    { label: 'Retenir pour la commission', to: 'Retenue pour la commission', positive: true },
    { label: 'Non retenue', to: 'Non retenue', positive: false }] },
  'Retenue pour la commission': { role: 'Membre Commission', actions: [
    { label: 'Décider une suite', to: 'Suite décidée', positive: true },
    { label: 'Sans suite', to: 'Sans suite', positive: false }] }
};

const THRESHOLD = 40; // règle de démonstration, à fixer par la commission
const ALERT_RULES = ["écart texte/tableau supérieur à 1 point de taux", `taux d'exécution inférieur à ${THRESHOLD} % à mi-année`];

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const fr = (n: number) => n.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const stamp = () => new Date().toISOString().replace('T', ' ').substring(0, 16) + ' UTC';

const TOTAL_BUDGET = 6740.1; // Mds FCFA
const TOTAL_EXECUTED = 3250.0; // Mds FCFA, à mi-année
const EXECUTION_RATE = Math.round((TOTAL_EXECUTED / TOTAL_BUDGET) * 1000) / 10;
const BUDGET_GROWTH = Math.round((TOTAL_BUDGET / 6325 - 1) * 1000) / 10;

const MINISTRY_EXECUTION_DATA = [
  { name: "Santé publique", kw: "sante", vote: 320.5, execute: 145.2 },
  { name: "Éducation de base", kw: "education", vote: 410.0, execute: 215.8 },
  { name: "Travaux publics", kw: "travaux", vote: 580.4, execute: 220.1 },
  { name: "Eau et énergie", kw: "eau", vote: 210.2, execute: 125.6 },
  { name: "Agriculture", kw: "agricult", vote: 195.0, execute: 72.0 },
  { name: "Défense", kw: "defense", vote: 450.0, execute: 280.5 }
].map(m => ({ ...m, rate: Math.round((m.execute / m.vote) * 1000) / 10 }));

const HISTORICAL_TRENDS = [
  { year: '2022', prevision: 5750, execution: 5420 as number | null },
  { year: '2023', prevision: 6325, execution: 6100 as number | null },
  { year: '2024 (mi-année)', prevision: 6740, execution: 3250 as number | null },
  { year: '2025 (PLF)', prevision: 7120, execution: null as number | null },
];

const INITIAL_ALERTS: AlertItem[] = [
  {
    id: "ALT-001", document: "MINFI, rapport d'exécution du budget à fin juin 2024", section: "pp. 9-10, tableau 2",
    ministry: "Finances (droits d'enregistrement)", type: "Divergence entre texte et tableau", priority: "Prioritaire",
    rule: ALERT_RULES[0], calc: "41,5 / 108,3 = 38,3 % (le texte indique 95,2 %)",
    description: "Le texte commente un taux de réalisation de 95,2 % pour les droits d'enregistrement (41,4 milliards), alors que le tableau 2 indique 41,5 milliards sur une prévision de 108,3 milliards, soit un taux recalculé de 38,3 %.",
    status: "À vérifier", detectedAt: "2026-10-06 14:12", demo: false
  },
  {
    id: "ALT-002", document: "Données de démonstration", section: "Exécution par ministère",
    ministry: "Travaux publics", type: "Sous-exécution", priority: "Vigilance",
    rule: ALERT_RULES[1], calc: "220,1 / 580,4 = 37,9 % (taux global : 48,2 %)",
    description: "Le taux d'exécution de Travaux publics (37,9 %) est inférieur au seuil de 40 % et au taux global à mi-année. Ce signal peut résulter d'un calendrier de décaissement particulier : il appelle une vérification, non une conclusion.",
    status: "À vérifier", detectedAt: "2026-10-06 14:12", demo: true
  },
  {
    id: "ALT-003", document: "Données de démonstration", section: "Exécution par ministère",
    ministry: "Agriculture", type: "Sous-exécution", priority: "Vigilance",
    rule: ALERT_RULES[1], calc: "72,0 / 195,0 = 36,9 % (taux global : 48,2 %)",
    description: "Le taux d'exécution de l'Agriculture (36,9 %) est inférieur au seuil de 40 % et au taux global à mi-année. Un changement de nomenclature ou un décaissement tardif peut l'expliquer : la qualification relève de l'examen humain.",
    status: "À vérifier", detectedAt: "2026-10-06 14:12", demo: true
  }
];

const INITIAL_DOCUMENTS = [
  { id: 1, title: "Rapport d'exécution du budget de l'État (MINFI), fin juin 2024", status: "Indexé", provenance: "Site de la Direction générale du budget", date: "2026-10-06", type: "Rapport trimestriel", demo: false },
  { id: 2, title: "Loi de finances de l'exercice 2024", status: "Indexé", provenance: "À contrôler", date: "démonstration", type: "Loi de finances", demo: true },
  { id: 3, title: "Documents budgétaires de l'Assemblée nationale, exercices 2020-2026", status: "Indexé", provenance: "À contrôler", date: "démonstration", type: "Documents budgétaires", demo: true }
];

const INITIAL_AUDIT_LOGS = [
  { id: 101, timestamp: "2026-10-06 14:10 UTC", user: "Système (ingestion)", action: "Ingestion et extraction", detail: "Rapport MINFI fin juin 2024 : extraction des tableaux, contrôle de provenance", status: "Succès" },
  { id: 102, timestamp: "2026-10-06 14:12 UTC", user: "Système (moteur d'alerte)", action: "Détection", detail: "Alerte ALT-001, règle « écart texte/tableau », calcul 41,5 / 108,3 = 38,3 %", status: "Générée" }
];

const SUFFIX = "\n\nRésultat à faire vérifier par un administrateur parlementaire avant tout usage.";
const DEMO_SRC = { doc: "Données de démonstration", page: "Exécution par ministère" };

function buildAnswer(query: string, alerts: AlertItem[]): { text: string; sources: Array<{ doc: string; page: string }> } {
  const q = norm(query);
  const low = MINISTRY_EXECUTION_DATA.filter(m => m.rate < THRESHOLD);
  const row = MINISTRY_EXECUTION_DATA.find(m => q.includes(m.kw));
  if (row) {
    const lecture = row.rate < THRESHOLD ? `inférieur au seuil de ${THRESHOLD} % : un signal est déclenché` : "supérieur au seuil : aucun signal déclenché";
    return { text: `${row.name}, à mi-année :\n• Crédits votés : ${fr(row.vote)} Mds FCFA.\n• Crédits exécutés : ${fr(row.execute)} Mds FCFA.\n• Calcul : ${fr(row.execute)} / ${fr(row.vote)} = ${fr(row.rate)} %, à comparer au taux global (${fr(EXECUTION_RATE)} %) et au seuil (${THRESHOLD} %).\n• Lecture : taux ${lecture}.` + SUFFIX, sources: [DEMO_SRC] };
  }
  if (/seuil|sous.?execution/.test(q)) {
    return { text: `Ministères sous le seuil de ${THRESHOLD} % à mi-année :\n` + low.map(m => `• ${m.name} : ${fr(m.execute)} / ${fr(m.vote)} = ${fr(m.rate)} %`).join('\n') + "\n\nLe seuil est un paramètre de démonstration : il doit être fixé par la commission." + SUFFIX, sources: [DEMO_SRC] };
  }
  if (/ecart|anomalie|alerte|incoherence|t2/.test(q)) {
    return { text: `${alerts.length} alerte(s) dans le registre :\n` + alerts.map(a => `• ${a.id} (${a.priority.toLowerCase()}) : ${a.type}, ${a.ministry} ; statut : ${a.status}.`).join('\n') + "\n\nALT-001 : le texte du rapport MINFI indique 95,2 % pour les droits d'enregistrement, alors que le tableau 2 donne 41,5 / 108,3 = 38,3 %. Écart à vérifier dans le document source." + SUFFIX, sources: [{ doc: "MINFI, rapport d'exécution du budget à fin juin 2024", page: "pp. 9-10, tableau 2" }] };
  }
  if (/note|briefing|synthese|commission/.test(q)) {
    return { text: `Note de travail pour la Commission des Finances et du Budget (document d'analyse, non un rapport de commission) :\n1. Taux global d'exécution à mi-année : ${fr(EXECUTION_RATE)} % (${fr(TOTAL_EXECUTED)} / ${fr(TOTAL_BUDGET)}).\n2. Ministères sous le seuil de ${THRESHOLD} % : ` + low.map(m => `${m.name} (${fr(m.rate)} %)`).join(', ') + ".\n3. Signal documentaire ALT-001 : écart entre le texte et le tableau 2 du rapport MINFI, en attente de vérification.\nLes suites éventuelles relèvent de la commission." + SUFFIX, sources: [DEMO_SRC] };
  }
  return { text: "Cette maquette ne contient pas de donnée permettant de répondre à cette question. Analyses disponibles : exécution d'un ministère, ministères sous le seuil, alertes en cours, note de travail pour la commission.", sources: [] };
}

export default function App() {
  // Navigation State
  const [activeTab, setActiveTab] = useState<'dashboard' | 'agent' | 'documents' | 'alerts' | 'audit'>('dashboard');
  const [userRole, setUserRole] = useState<Role>('Administrateur');
  
  // Dashboard & Filter States
  const [exerciseYear, setExerciseYear] = useState('2024');
  const [selectedMinistry, setSelectedMinistry] = useState('Tous');

  // Dynamic Data States
  const [alerts, setAlerts] = useState(INITIAL_ALERTS);
  const [auditLogs, setAuditLogs] = useState(INITIAL_AUDIT_LOGS);
  const [documents, setDocuments] = useState(INITIAL_DOCUMENTS);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState(false);
  const [docQuery, setDocQuery] = useState('');

  // Chatbot / Agent IA State
  const [messages, setMessages] = useState<Array<{sender: string, text: string, sources?: Array<{doc: string, page: string}>}>>([
    {
      sender: 'agent',
      text: "Bonjour. Je signale des écarts, je calcule des taux et je prépare des notes de travail. Je ne qualifie pas et je ne décide pas : la vérification et les suites relèvent des parlementaires.",
      sources: []
    }
  ]);
  const [inputQuery, setInputQuery] = useState('');
  const [isAnalysing, setIsAnalysing] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Auto-scroll chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isAnalysing]);

  // Étape du circuit de validation : seule la fonction concernée peut agir
  const handleDecision = (alert: AlertItem, to: AlertStatus) => {
    if (WORKFLOW[alert.status]?.role !== userRole) return;
    setAlerts(prev => prev.map(a => a.id === alert.id ? { ...a, status: to } : a));
    const newLog = {
      id: Date.now(),
      timestamp: stamp(),
      user: ROLE_LABELS[userRole],
      action: `Alerte ${alert.id} : ${alert.status} → ${to}`,
      detail: `Document : ${alert.document} (${alert.section}) ; règle : ${alert.rule} ; calcul : ${alert.calc}`,
      status: to
    };
    setAuditLogs(prev => [newLog, ...prev]);
  };

  // AI Prompt Handlers
  const handleSendPrompt = (promptText?: string) => {
    const query = promptText || inputQuery;
    if (!query.trim()) return;

    // Add User Message
    const userMsg = { sender: 'user', text: query };
    setMessages(prev => [...prev, userMsg]);
    setInputQuery('');
    setIsAnalysing(true);

    // Simulate AI Agent Process with Domain-Specific Reasoning
    setTimeout(() => {
      const agentResponse = { sender: 'agent', ...buildAnswer(query, alerts) };

      setMessages(prev => [...prev, agentResponse]);
      setIsAnalysing(false);
    }, 1200);
  };

  // Document Ingestion Handler
  const handleSimulateUpload = () => {
    setIsUploading(true);
    setTimeout(() => {
      setIsUploading(false);
      setUploadSuccess(true);
      const newDoc = {
        id: Date.now(),
        title: "Document de démonstration (ingestion simulée)",
        status: "Indexé",
        provenance: "À contrôler",
        date: new Date().toISOString().split('T')[0],
        type: "Simulation",
        demo: true
      };
      setDocuments(prev => [newDoc, ...prev]);

      // Add Audit Log
      const newLog = {
        id: Date.now(),
        timestamp: stamp(),
        user: ROLE_LABELS[userRole],
        action: "Ingestion Documentaire",
        detail: `Téléversement du fichier '${newDoc.title}' pour parsing OCR`,
        status: "Succès"
      };
      setAuditLogs(prev => [newLog, ...prev]);

      setTimeout(() => setUploadSuccess(false), 4000);
    }, 1500);
  };

  // Filtered Ministry Data
  const filteredMinistryData = selectedMinistry === 'Tous'
    ? MINISTRY_EXECUTION_DATA
    : MINISTRY_EXECUTION_DATA.filter(m => m.name === selectedMinistry);

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col font-sans antialiased">
      <div className="bg-amber-500/10 border-b border-amber-500/30 text-amber-300 text-xs px-4 py-2 text-center">
        <strong>Maquette illustrative.</strong> Données de démonstration, sauf l'alerte ALT-001 (MINFI, fin juin 2024, pp. 9-10, tableau 2). Ce n'est pas un système en fonctionnement.
      </div>
      {/* --- TOP HEADER / NAVIGATION --- */}
      <header className="bg-slate-950 border-b border-slate-800 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-2 py-2 md:h-16 md:py-0">
            
            {/* Branding & Logo */}
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-600 flex items-center justify-center shadow-lg shadow-emerald-900/40">
                <Scale className="w-6 h-6 text-white" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-white leading-tight flex items-center gap-2">
                  PARLA-BUDGET <span className="bg-emerald-950 text-emerald-400 border border-emerald-700 text-xs px-2 py-0.5 rounded-full font-mono">IA SOUVERAINE</span>
                </h1>
                <p className="text-xs text-slate-400">Système Parlementaire d'Analyse & Contrôle Budgétaire</p>
              </div>
            </div>

            {/* Navigation Tabs */}
            <nav className="order-last w-full md:order-none md:w-auto flex space-x-1 overflow-x-auto">
              {[
                { id: 'dashboard', label: 'Tableau de Bord', icon: Layers },
                { id: 'agent', label: 'Agent IA & Briefing', icon: Bot },
                { id: 'alerts', label: 'Alertes & Anomalies', icon: AlertTriangle, badge: alerts.filter(a => a.status === 'À vérifier').length },
                { id: 'documents', label: 'Corpus Documentaire', icon: FileText },
                { id: 'audit', label: 'Traçabilité & Journal', icon: History }
              ].map(tab => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id as any)}
                    className={`flex items-center space-x-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors relative ${
                      isActive 
                        ? 'bg-emerald-600/20 text-emerald-400 border border-emerald-500/30' 
                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{tab.label}</span>
                    {tab.badge !== undefined && tab.badge > 0 ? (
                      <span className="bg-amber-500 text-slate-950 text-xs font-bold rounded-full w-5 h-5 flex items-center justify-center ml-1">
                        {tab.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </nav>

            {/* Role Selector */}
            <div className="flex items-center space-x-3">
              <div className="bg-slate-900 border border-slate-800 rounded-lg p-1 flex items-center space-x-2">
                <UserCheck className="w-4 h-4 text-emerald-400 ml-2" />
                <select
                  value={userRole}
                  onChange={(e) => setUserRole(e.target.value as Role)}
                  className="bg-transparent text-xs text-slate-300 font-medium border-none focus:ring-0 cursor-pointer pr-4"
                >
                  <option value="Administrateur" className="bg-slate-900 text-slate-200">Rôle : administrateur parlementaire</option>
                  <option value="Rapporteur" className="bg-slate-900 text-slate-200">Rôle : rapporteur</option>
                  <option value="Membre Commission" className="bg-slate-900 text-slate-200">Rôle : membre de la commission</option>
                </select>
              </div>
            </div>

          </div>
        </div>
      </header>

      {/* --- MAIN CONTENT AREA --- */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        
        {/* GLOBAL FILTERS BAR */}
        <div className="bg-slate-950/70 border border-slate-800/80 rounded-xl p-4 mb-6 flex flex-wrap items-center justify-between gap-4 backdrop-blur-md">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center space-x-2 text-slate-400 text-sm">
              <Filter className="w-4 h-4 text-emerald-500" />
              <span className="font-medium text-slate-300">Filtres Budgétaires :</span>
            </div>

            {/* Year */}
            <div className="flex items-center space-x-2 bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5">
              <span className="text-xs text-slate-400">Exercice:</span>
              <select 
                value={exerciseYear} 
                onChange={(e) => setExerciseYear(e.target.value)}
                className="bg-transparent text-xs text-emerald-400 font-semibold border-none focus:ring-0 cursor-pointer"
              >
                <option value="2024" className="bg-slate-900">2024 (En cours)</option>
                <option value="2023" disabled className="bg-slate-900">2023 (données non chargées)</option>
                <option value="2022" disabled className="bg-slate-900">2022 (données non chargées)</option>
              </select>
            </div>

            {/* Ministry */}
            <div className="flex items-center space-x-2 bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5">
              <span className="text-xs text-slate-400">Ministère / Section:</span>
              <select 
                value={selectedMinistry} 
                onChange={(e) => setSelectedMinistry(e.target.value)}
                className="bg-transparent text-xs text-slate-200 font-medium border-none focus:ring-0 cursor-pointer"
              >
                <option value="Tous" className="bg-slate-900">Tous les ministères</option>
                {MINISTRY_EXECUTION_DATA.map(m => (
                  <option key={m.name} value={m.name} className="bg-slate-900">{m.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center space-x-2 text-xs text-slate-400">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Infrastructure Sécurisée en Réseau Fermé</span>
          </div>
        </div>

        {/* --- TAB 1: DASHBOARD --- */}
        {activeTab === 'dashboard' && (
          <div className="space-y-6">
            
            {/* KPI Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-slate-950 border border-slate-800 p-5 rounded-2xl relative overflow-hidden">
                <div className="flex justify-between items-start">
                  <div>
                    <p className="text-xs font-medium text-slate-400">Enveloppe Budgétaire Globale</p>
                    <h3 className="text-2xl font-bold text-white mt-1">{TOTAL_BUDGET.toLocaleString('fr-FR')} <span className="text-sm font-normal text-slate-400">Mds FCFA</span></h3>
                  </div>
                  <div className="p-2 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-emerald-400">
                    <Building2 className="w-5 h-5" />
                  </div>
                </div>
                <div className="mt-3 flex items-center text-xs text-emerald-400">
                  <ArrowUpRight className="w-3.5 h-3.5 mr-1" />
                  <span>+{fr(BUDGET_GROWTH)} % par rapport à la prévision 2023</span>
                </div>
              </div>

              <div className="bg-slate-950 border border-slate-800 p-5 rounded-2xl relative overflow-hidden">
                <div className="flex justify-between items-start">
                  <div>
                    <p className="text-xs font-medium text-slate-400">Taux d'exécution (mi-année)</p>
                    <h3 className="text-2xl font-bold text-emerald-400 mt-1">{fr(EXECUTION_RATE)} %</h3>
                  </div>
                  <div className="p-2 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-emerald-400">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                </div>
                <div className="mt-4 w-full bg-slate-800 rounded-full h-2">
                  <div className="bg-emerald-500 h-2 rounded-full transition-all duration-500" style={{ width: `${EXECUTION_RATE}%` }}></div>
                </div>
              </div>

              <div className="bg-slate-950 border border-slate-800 p-5 rounded-2xl relative overflow-hidden">
                <div className="flex justify-between items-start">
                  <div>
                    <p className="text-xs font-medium text-slate-400">Incohérences et écarts détectés</p>
                    <h3 className="text-2xl font-bold text-amber-400 mt-1">{alerts.length} <span className="text-xs font-normal text-slate-400">Alertes</span></h3>
                  </div>
                  <div className="p-2 bg-amber-500/10 border border-amber-500/20 rounded-xl text-amber-400">
                    <AlertTriangle className="w-5 h-5" />
                  </div>
                </div>
                <div className="mt-3 flex items-center text-xs text-amber-400">
                  <span>{alerts.filter(a => a.status === 'À vérifier').length} à vérifier par un administrateur</span>
                </div>
              </div>

              <div className="bg-slate-950 border border-slate-800 p-5 rounded-2xl relative overflow-hidden">
                <div className="flex justify-between items-start">
                  <div>
                    <p className="text-xs font-medium text-slate-400">Documents Ingestés</p>
                    <h3 className="text-2xl font-bold text-white mt-1">{documents.length} <span className="text-xs font-normal text-slate-400">Rapports/Lois</span></h3>
                  </div>
                  <div className="p-2 bg-blue-500/10 border border-blue-500/20 rounded-xl text-blue-400">
                    <FileText className="w-5 h-5" />
                  </div>
                </div>
                <div className="mt-3 text-xs text-slate-400">
                  <span>Dernière synchro: MINFI T2 2024</span>
                </div>
              </div>
            </div>

            {/* CHARTS SECTION */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              
              {/* Chart 1: Sector Execution Rates */}
              <div className="lg:col-span-2 bg-slate-950 border border-slate-800 p-5 rounded-2xl">
                <div className="flex justify-between items-center mb-4">
                  <div>
                    <h4 className="font-bold text-slate-200">Exécution Budgétaire par Ministère Référent</h4>
                    <p className="text-xs text-slate-400">Comparaison entre Crédits Votés et Crédits Exécutés (Milliards FCFA)</p>
                  </div>
                  <span className="text-xs bg-slate-900 border border-slate-800 px-2.5 py-1 rounded-md text-slate-400 font-mono">T2 {exerciseYear}</span>
                </div>
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={filteredMinistryData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="name" stroke="#64748b" fontSize={12} tickLine={false} />
                      <YAxis stroke="#64748b" fontSize={12} tickLine={false} />
                      <Tooltip 
                        contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '0.75rem', color: '#f8fafc' }}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '10px' }} />
                      <Bar dataKey="vote" name="Crédits Votés" fill="#334155" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="execute" name="Crédits Exécutés" fill="#10b981" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Chart 2: Historical Multi-Year Trends */}
              <div className="bg-slate-950 border border-slate-800 p-5 rounded-2xl flex flex-col justify-between">
                <div>
                  <div className="flex justify-between items-center mb-4">
                    <div>
                      <h4 className="font-bold text-slate-200">Évolution Pluriannuelle</h4>
                      <p className="text-xs text-slate-400">Trajectoire des lois de finances (2022 - 2025)</p>
                    </div>
                  </div>
                  <div className="h-56 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={HISTORICAL_TRENDS} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                        <XAxis dataKey="year" stroke="#64748b" fontSize={12} />
                        <YAxis stroke="#64748b" fontSize={12} />
                        <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', color: '#f8fafc' }} />
                        <Line type="monotone" dataKey="prevision" name="Prévisions" stroke="#10b981" strokeWidth={2} dot={{ r: 4 }} />
                        <Line type="monotone" dataKey="execution" name="Réalisations" stroke="#f59e0b" strokeWidth={2} dot={{ r: 4 }} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="bg-slate-900/60 p-3 rounded-xl border border-slate-800/80 text-xs text-slate-400 flex items-start space-x-2 mt-2">
                  <Info className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>Réalisations 2024 : exécution à mi-année, non comparable aux années complètes. 2025 : projet de loi de finances, sans réalisations.</span>
                </div>
              </div>

            </div>

            {/* QUICK ALERTS PREVIEW */}
            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-5">
              <div className="flex justify-between items-center mb-4">
                <div className="flex items-center space-x-2">
                  <AlertTriangle className="w-5 h-5 text-amber-400" />
                  <h4 className="font-bold text-slate-200">Dernières Alertes Générées par l'IA (Validation Humaine Requise)</h4>
                </div>
                <button 
                  onClick={() => setActiveTab('alerts')}
                  className="text-xs text-emerald-400 hover:text-emerald-300 font-medium flex items-center gap-1 transition-colors"
                >
                  <span>Voir toutes les alertes ({alerts.length})</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-3">
                {alerts.slice(0, 2).map((alert) => (
                  <div key={alert.id} className="bg-slate-900 border border-slate-800 p-4 rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-1 max-w-3xl">
                      <div className="flex items-center space-x-2">
                        <span className="bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs px-2 py-0.5 rounded font-mono font-semibold">
                          {alert.type}
                        </span>
                        <span className="text-xs text-slate-400">{alert.document} — <strong className="text-slate-300">{alert.section}</strong></span>
                      </div>
                      <p className="text-sm text-slate-200 font-medium">{alert.description}</p>
                    </div>

                    <div className="flex items-center space-x-2 shrink-0">
                      <span className="text-xs px-2.5 py-1 rounded-md font-medium border bg-slate-800 border-slate-700 text-slate-300">{alert.status}</span>
                      <button onClick={() => setActiveTab('alerts')} className="text-xs text-emerald-400 hover:text-emerald-300 font-medium px-3 py-1.5 rounded-lg border border-emerald-500/30 transition-colors">Ouvrir</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

          </div>
        )}

        {/* --- TAB 2: AGENT IA CHAT & BRIEFING --- */}
        {activeTab === 'agent' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 h-[720px]">
            
            {/* Left Column: Context & Prompts */}
            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center space-x-2 mb-4">
                  <div className="w-8 h-8 rounded-lg bg-emerald-600/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                    <Bot className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-100 text-sm">Agent IA d'Analyse Budgétaire</h3>
                    <p className="text-xs text-slate-400">Assistante documentaire & RAG souverain</p>
                  </div>
                </div>

                <div className="bg-slate-900/80 border border-slate-800 p-3.5 rounded-xl text-xs text-slate-300 space-y-2 mb-6">
                  <p className="font-semibold text-emerald-400">Périmètre d'action de l'Agent :</p>
                  <ul className="list-disc list-inside space-y-1 text-slate-400">
                    <li>Parsing & Extraction RAG des textes et tableaux PDF.</li>
                    <li>Rapprochement entre Lois de Finances & Rapports d'Exécution.</li>
                    <li>Notes de travail pour la commission (jamais de qualification ni de décision).</li>
                  </ul>
                </div>

                <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3">Recommandations de Requêtes :</h4>
                <div className="space-y-2">
                  {[
                    "Analyser l'exécution du ministère de la Santé",
                    "Détecter les écarts dans le rapport T2 2024",
                    "Générer une note de briefing pour la Commission des Finances",
                    "Quels ministères sont sous le seuil d'exécution ?"
                  ].map((prompt, i) => (
                    <button
                      key={i}
                      onClick={() => handleSendPrompt(prompt)}
                      className="w-full text-left text-xs bg-slate-900 hover:bg-slate-800/80 border border-slate-800 hover:border-emerald-500/40 p-3 rounded-xl text-slate-300 hover:text-emerald-300 transition-all flex items-center justify-between group"
                    >
                      <span>"{prompt}"</span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-emerald-400" />
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-4 border-t border-slate-800/80 text-xs text-slate-500 flex items-center space-x-2">
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
                <span>Traçabilité complète des sources & contrôle humain obligatoire.</span>
              </div>
            </div>

            {/* Right Column: Chat Conversation */}
            <div className="lg:col-span-2 bg-slate-950 border border-slate-800 rounded-2xl flex flex-col h-full overflow-hidden">
              
              {/* Chat Messages Header */}
              <div className="p-4 border-b border-slate-800 bg-slate-900/50 flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                  <span className="text-xs font-semibold text-slate-300">Session d'interrogation dynamique</span>
                </div>
                <span className="text-xs font-mono text-slate-500">Corpus: 2024 (Loi & Rapports MINFI)</span>
              </div>

              {/* Chat Stream */}
              <div className="flex-1 p-4 overflow-y-auto space-y-4">
                {messages.map((msg, index) => (
                  <div
                    key={index}
                    className={`flex ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div className={`max-w-2xl rounded-2xl p-4 text-sm ${
                      msg.sender === 'user'
                        ? 'bg-emerald-600 text-white rounded-br-none'
                        : 'bg-slate-900 border border-slate-800 text-slate-200 rounded-bl-none space-y-3'
                    }`}>
                      <div className="whitespace-pre-line leading-relaxed">
                        {msg.text}
                      </div>

                      {/* Source Citations for AI Responses */}
                      {msg.sources && msg.sources.length > 0 && (
                        <div className="pt-3 border-t border-slate-800/80 mt-2 space-y-1">
                          <p className="text-xs font-semibold text-emerald-400 flex items-center gap-1">
                            <Search className="w-3 h-3" /> Source(s) Documentaire(s) Vérifiée(s) :
                          </p>
                          {msg.sources.map((src, idx) => (
                            <div key={idx} className="text-xs bg-slate-950/60 px-2.5 py-1 rounded border border-slate-800 text-slate-400 flex justify-between font-mono">
                              <span>{src.doc}</span>
                              <span className="text-slate-300">{src.page}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))}

                {isAnalysing && (
                  <div className="flex justify-start">
                    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 text-slate-400 text-xs flex items-center space-x-3">
                      <RefreshCw className="w-4 h-4 animate-spin text-emerald-400" />
                      <span>Extraction RAG en cours & analyse de cohérence dans le corpus budgétaire...</span>
                    </div>
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Chat Input Bar */}
              <div className="p-4 border-t border-slate-800 bg-slate-900/40">
                <form 
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSendPrompt();
                  }}
                  className="flex items-center space-x-2"
                >
                  <input
                    type="text"
                    value={inputQuery}
                    onChange={(e) => setInputQuery(e.target.value)}
                    placeholder="Posez une question sur le budget (ex : taux d'exécution de Travaux publics) ou demandez une note de travail..."
                    className="flex-1 bg-slate-900 border border-slate-800 rounded-xl px-4 py-3 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-emerald-500 transition-colors"
                  />
                  <button
                    type="submit"
                    disabled={isAnalysing || !inputQuery.trim()}
                    className="bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-600 text-white px-4 py-3 rounded-xl transition-colors flex items-center justify-center shrink-0"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </div>

            </div>

          </div>
        )}

        {/* --- TAB 3: ALERTS & ANOMALIES FEED --- */}
        {activeTab === 'alerts' && (
          <div className="space-y-6">
            <div className="flex justify-between items-center">
              <div>
                <h3 className="text-xl font-bold text-white">Registre des Alertes & Incohérences Budgétaires</h3>
                <p className="text-xs text-slate-400">Le système signale ; l'administrateur vérifie, le rapporteur apprécie, la commission décide. Règles de démonstration, à fixer par la commission : {ALERT_RULES.join(' ; ')}.</p>
              </div>
              <div className="flex items-center space-x-2">
                <span className="text-xs text-slate-400">Statut :</span>
                <span className="bg-amber-500/10 text-amber-400 border border-amber-500/20 px-3 py-1 rounded-lg text-xs font-semibold">
                  {alerts.filter(a => a.status === 'À vérifier').length} à vérifier
                </span>
              </div>
            </div>

            <div className="space-y-4">
              {alerts.map((alert) => (
                <div key={alert.id} className="bg-slate-950 border border-slate-800 rounded-2xl p-6 transition-all hover:border-slate-700">
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                    
                    <div className="space-y-3 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="bg-slate-900 text-slate-300 border border-slate-800 text-xs font-mono px-2.5 py-1 rounded-md">
                          {alert.id}
                        </span>
                        <span className={`text-xs font-bold px-2.5 py-1 rounded-md border ${
                          alert.priority === 'Prioritaire' 
                            ? 'bg-rose-500/10 text-rose-400 border-rose-500/30' 
                            : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                        }`}>
                          Alerte {alert.priority.toLowerCase()}
                        </span>
                        <span className="bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-xs px-2.5 py-1 rounded-md font-medium">
                          {alert.type}
                        </span>
                      </div>

                      <h4 className="text-base font-bold text-slate-100">{alert.description}</h4>

                      <div className="text-xs bg-slate-900 border border-slate-800 rounded-lg p-3 space-y-1 text-slate-400">
                        <p><span className="text-slate-500">Règle déclenchée :</span> <strong className="text-slate-300">{alert.rule}</strong></p>
                        <p><span className="text-slate-500">Calcul :</span> <strong className="font-mono text-slate-300">{alert.calc}</strong></p>
                        <p className="text-slate-500">Un signal d'analyse, pas une conclusion : la qualification relève de l'examen humain.{alert.demo ? ' Exemple de démonstration.' : ''}</p>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs text-slate-400 pt-2 border-t border-slate-900">
                        <div>
                          <span className="text-slate-500">Document d'origine:</span> <strong className="text-slate-300">{alert.document}</strong>
                        </div>
                        <div>
                          <span className="text-slate-500">Localisation:</span> <strong className="text-slate-300">{alert.section}</strong>
                        </div>
                        <div>
                          <span className="text-slate-500">Ministère concerné:</span> <strong className="text-slate-300">{alert.ministry}</strong>
                        </div>
                        <div>
                          <span className="text-slate-500">Détecté le:</span> <strong className="text-slate-300">{alert.detectedAt}</strong>
                        </div>
                      </div>
                    </div>

                    {/* Action Panel for Human Validation */}
                    <div className="bg-slate-900 border border-slate-800/80 p-4 rounded-xl flex flex-col justify-between shrink-0 min-w-[220px]">
                      <span className="text-xs text-slate-400 mb-2 font-medium">Étape en cours : {alert.status}</span>
                      {WORKFLOW[alert.status] ? (
                        WORKFLOW[alert.status].role === userRole ? (
                          <div className="space-y-2">
                            {WORKFLOW[alert.status].actions.map(act => (
                              <button
                                key={act.to}
                                onClick={() => handleDecision(alert, act.to)}
                                className={act.positive
                                  ? 'w-full bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold py-2 px-3 rounded-lg transition-colors'
                                  : 'w-full bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium py-2 px-3 rounded-lg transition-colors'}
                              >
                                {act.label}
                              </button>
                            ))}
                          </div>
                        ) : (
                          <p className="text-xs text-slate-500">Action attendue de : <strong className="text-slate-300">{ROLE_LABELS[WORKFLOW[alert.status].role]}</strong>. Changez de rôle pour simuler l'étape suivante.</p>
                        )
                      ) : (
                        <p className="text-xs text-slate-400">Traitement terminé : <strong className="text-slate-300">{alert.status}</strong>.</p>
                      )}
                    </div>

                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* --- TAB 4: DOCUMENT MANAGEMENT & PROCESSING HUB --- */}
        {activeTab === 'documents' && (
          <div className="space-y-6">
            <div className="flex justify-between items-center">
              <div>
                <h3 className="text-xl font-bold text-white">Hub de Traitement Documentaire</h3>
                <p className="text-xs text-slate-400">Ingestion des rapports de finances publiques, numérisation OCR & extraction structurée</p>
              </div>
            </div>

            {/* Upload Simulator */}
            <div className="bg-slate-950 border-2 border-dashed border-slate-800 hover:border-emerald-500/50 rounded-2xl p-8 text-center transition-colors">
              <Upload className="w-10 h-10 text-emerald-500 mx-auto mb-3" />
              <h4 className="font-bold text-slate-200 text-sm">Déposer un document budgétaire (PDF, Excel, Scan)</h4>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                L'Agent IA appliquera la numérisation OCR, l'extraction des nomenclatures comptables et le contrôle de cohérence arithmétique.
              </p>
              
              <div className="mt-4 flex items-center justify-center gap-3">
                <button 
                  onClick={handleSimulateUpload}
                  disabled={isUploading || userRole !== 'Administrateur'}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold px-4 py-2.5 rounded-xl transition-colors flex items-center gap-2 disabled:bg-slate-800"
                >
                  {isUploading ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Extraction OCR & Indexation...</span>
                    </>
                  ) : (
                    <>
                      <PlusCircle className="w-4 h-4" />
                      <span>Simuler l'ingestion d'un fichier</span>
                    </>
                  )}
                </button>
              </div>

              {userRole !== 'Administrateur' && (
                <p className="text-xs text-slate-500 mt-3">Seul l'administrateur parlementaire peut ingérer un document.</p>
              )}

              {uploadSuccess && (
                <p className="text-xs text-emerald-400 font-medium mt-3 flex items-center justify-center gap-1">
                  <Check className="w-4 h-4" /> Fichier ajouté au corpus et indexé avec succès !
                </p>
              )}
            </div>

            {/* Processed Documents List */}
            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-5">
              <h4 className="font-bold text-slate-200 text-sm mb-3">Corpus documentaire traité et indexé ({documents.length})</h4>
              <input
                type="text"
                value={docQuery}
                onChange={(e) => setDocQuery(e.target.value)}
                placeholder="Rechercher dans le corpus..."
                aria-label="Rechercher dans le corpus"
                className="w-full mb-4 bg-slate-900 border border-slate-800 rounded-xl px-4 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-emerald-500"
              />
              <div className="space-y-3">
                {documents.filter(d => norm(d.title).includes(norm(docQuery))).map((doc) => (
                  <div key={doc.id} className="bg-slate-900 border border-slate-800/80 p-4 rounded-xl flex items-center justify-between">
                    <div className="flex items-center space-x-3">
                      <div className="p-2.5 bg-slate-800 rounded-lg text-emerald-400">
                        <FileText className="w-5 h-5" />
                      </div>
                      <div>
                        <h5 className="text-sm font-semibold text-slate-200">{doc.title}</h5>
                        <p className="text-xs text-slate-500">Provenance : {doc.provenance} • Importé le {doc.date} • <span className="text-slate-400">{doc.type}</span>{doc.demo ? ' • démonstration' : ''}</p>
                      </div>
                    </div>

                    <div className="flex items-center space-x-3">
                      <span className="bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-xs px-2.5 py-1 rounded-md font-medium">
                        {doc.status}
                      </span>
                      <button className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg transition-colors">
                        <Eye className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* --- TAB 5: GOVERNANCE & AUDIT LOGS --- */}
        {activeTab === 'audit' && (
          <div className="space-y-6">
            <div>
              <h3 className="text-xl font-bold text-white">Journal d'Audit & Chaîne de Traçabilité</h3>
              <p className="text-xs text-slate-400">Historique des traitements automatiques et des interventions humaines (démonstration : réinitialisé à chaque actualisation)</p>
            </div>

            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4">
              <p className="text-xs font-semibold text-slate-400 mb-3">Chaîne de traçabilité de chaque résultat</p>
              <ol className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
                {['Document source', 'Donnée extraite', 'Traitement', 'Calcul', 'Résultat', 'Vérification humaine', 'Utilisation parlementaire'].map((s, i, arr) => (
                  <li key={s} className="flex items-center gap-2">
                    <span className="bg-slate-900 border border-slate-800 rounded-md px-2.5 py-1">{s}</span>
                    {i < arr.length - 1 && <ChevronRight className="w-3.5 h-3.5 text-slate-600" />}
                  </li>
                ))}
              </ol>
            </div>

            <div className="bg-slate-950 border border-slate-800 rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900 border-b border-slate-800 text-slate-400 font-semibold uppercase tracking-wider">
                    <tr>
                      <th className="p-4">Horodatage</th>
                      <th className="p-4">Acteur / Rôle</th>
                      <th className="p-4">Action</th>
                      <th className="p-4">Détails du Traitement</th>
                      <th className="p-4">Statut</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 text-slate-300">
                    {auditLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-900/40 transition-colors">
                        <td className="p-4 font-mono text-slate-400">{log.timestamp}</td>
                        <td className="p-4 font-semibold text-emerald-400">{log.user}</td>
                        <td className="p-4">{log.action}</td>
                        <td className="p-4 text-slate-400">{log.detail}</td>
                        <td className="p-4">
                          <span className="bg-slate-900 border border-slate-700 text-slate-300 px-2 py-0.5 rounded font-mono">
                            {log.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

      </main>

      {/* --- FOOTER --- */}
      <footer className="bg-slate-950 border-t border-slate-800 py-4 mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-center justify-between text-xs text-slate-500 gap-2">
          <p>Maquette illustrative du mémoire « L'intelligence artificielle au service du contrôle budgétaire parlementaire au Cameroun »</p>
          <div className="flex items-center space-x-4">
            <span>Principes appliqués : supervision humaine, traçabilité, explicabilité</span>
            <span>•</span>
            <span className="text-emerald-400 font-semibold">Supervision Humaine Active</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
