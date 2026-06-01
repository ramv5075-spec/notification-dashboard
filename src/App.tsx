import { useState, useEffect, useRef, useCallback } from "react";
import { Client } from "@stomp/stompjs";
import SockJS from "sockjs-client";
import axios from "axios";
import {
  AreaChart, Area, XAxis, YAxis, Tooltip,
  ResponsiveContainer, CartesianGrid, PieChart, Pie, Cell, Legend
} from "recharts";

const API = "http://localhost:8080/api";
const WS  = "http://localhost:8080/ws";

const theme = {
  bg:      "#0f1117",
  surface: "#1a1d27",
  surface2:"#22263a",
  border:  "#2a2f45",
  text:    "#e8eaf0",
  muted:   "#7b82a0",
  green:   "#00d4aa",
  blue:    "#4d9fff",
  purple:  "#7c6ff7",
  red:     "#ff5f6d",
  yellow:  "#ffb347",
};

const TYPE_COLORS: Record<string, string> = {
  EMAIL:   theme.blue,
  SMS:     theme.green,
  PUSH:    theme.purple,
  WEBHOOK: theme.yellow,
};

const STATUS_COLORS: Record<string, string> = {
  DELIVERED:  theme.green,
  FAILED:     theme.red,
  PROCESSING: theme.yellow,
  PENDING:    theme.muted,
  DEAD:       "#ff0000",
};

interface NotificationMessage {
  messageId:    string;
  type:         string;
  recipient:    string;
  subject:      string;
  payload:      string;
  status:       string;
  retryCount:   number;
  createdAt:    string;
}

interface Stats {
  totalSent:   number;
  totalPushed: number;
}

const css = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: ${theme.bg}; color: ${theme.text};
    font-family: 'Inter', system-ui, sans-serif; }
  input, select {
    background: ${theme.surface2}; border: 1px solid ${theme.border};
    color: ${theme.text}; border-radius: 8px; padding: 9px 14px;
    font-size: 13px; outline: none; width: 100%;
  }
  input:focus, select:focus { border-color: ${theme.purple}; }
  input::placeholder { color: ${theme.muted}; }
  @keyframes fadeIn { from{opacity:0;transform:translateY(4px)} to{opacity:1;transform:none} }
  @keyframes pulse  { 0%,100%{opacity:1} 50%{opacity:.3} }
  .fade { animation: fadeIn .25s ease; }
  .ping { animation: pulse 2s infinite; }
  ::-webkit-scrollbar { width: 4px; }
  ::-webkit-scrollbar-track { background: transparent; }
  ::-webkit-scrollbar-thumb { background: ${theme.border}; border-radius: 4px; }
`;

function StatCard({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div style={{
      background: theme.surface, border: `1px solid ${theme.border}`,
      borderRadius: 12, padding: "16px 20px", flex: 1
    }}>
      <div style={{ fontSize: 11, color: theme.muted, marginBottom: 6,
        textTransform: "uppercase", letterSpacing: ".5px" }}>{label}</div>
      <div style={{ fontSize: 28, fontWeight: 700, color }}>{value}</div>
    </div>
  );
}

export default function App() {
  const [connected, setConnected]   = useState(false);
  const [messages, setMessages]     = useState<NotificationMessage[]>([]);
  const [alerts, setAlerts]         = useState<string[]>([]);
  const [stats, setStats]           = useState<Stats>({ totalSent: 0, totalPushed: 0 });
  const [chartData, setChartData]   = useState<any[]>(
    Array.from({ length: 20 }, (_, i) => ({ t: i, count: 0 }))
  );
  const [form, setForm] = useState({
    type: "EMAIL", recipient: "", subject: "", payload: ""
  });
  const [sending, setSending] = useState(false);
  const [result, setResult]   = useState<string | null>(null);
  const logRef = useRef<HTMLDivElement>(null);

  const typeCounts = messages.reduce((acc, m) => {
    acc[m.type] = (acc[m.type] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  const pieData = Object.entries(typeCounts).map(([name, value]) => ({ name, value }));

  const fetchStats = useCallback(async () => {
    try {
      const res = await axios.get(`${API}/stats`);
      setStats(res.data);
    } catch {}
  }, []);

  useEffect(() => {
    const client = new Client({
      webSocketFactory: () => new SockJS(WS),
      reconnectDelay: 3000,
      onConnect: () => {
        setConnected(true);

        client.subscribe("/topic/notifications", (msg) => {
          const m: NotificationMessage = JSON.parse(msg.body);
          setMessages(prev => [m, ...prev].slice(0, 100));
          setChartData(prev => {
            const next = [...prev.slice(1), { t: Date.now(), count: 1 }];
            return next;
          });
          fetchStats();
        });

        client.subscribe("/topic/alerts", (msg) => {
          setAlerts(prev => [msg.body, ...prev].slice(0, 20));
        });
      },
      onDisconnect: () => setConnected(false),
    });

    client.activate();
    fetchStats();
    const id = setInterval(fetchStats, 3000);
    return () => { client.deactivate(); clearInterval(id); };
  }, [fetchStats]);

  const handleSend = async () => {
    if (!form.recipient || !form.subject || !form.payload) return;
    setSending(true);
    setResult(null);
    try {
      const res = await axios.post(`${API}/notify`, form);
      setResult(`✓ Sent ${res.data.messageId}`);
      setForm(f => ({ ...f, recipient: "", subject: "", payload: "" }));
    } catch {
      setResult("✗ Failed to send");
    } finally { setSending(false); }
  };

  const delivered  = messages.filter(m => m.status === "DELIVERED").length;
  const failed     = messages.filter(m => m.status === "FAILED").length;
  const dlq        = messages.filter(m => m.status === "DEAD").length;

  return (
    <>
      <style>{css}</style>
      <div style={{ minHeight: "100vh", padding: "24px 32px", maxWidth: 1280, margin: "0 auto" }}>

        {/* Header */}
        <div style={{ display: "flex", justifyContent: "space-between",
          alignItems: "center", marginBottom: 24 }}>
          <div>
            <h1 style={{ fontSize: 20, fontWeight: 700 }}>
              Notification Service
              <span style={{ marginLeft: 10, fontSize: 11, color: theme.purple,
                background: theme.purple + "22", border: `1px solid ${theme.purple}44`,
                borderRadius: 20, padding: "2px 10px", fontWeight: 600 }}>KAFKA + WEBSOCKET</span>
            </h1>
            <p style={{ color: theme.muted, fontSize: 12, marginTop: 3 }}>
              Real-time delivery · At-least-once · Dead letter queue
            </p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span className="ping" style={{
              width: 8, height: 8, borderRadius: "50%",
              background: connected ? theme.green : theme.red,
              display: "inline-block"
            }}/>
            <span style={{ fontSize: 13, color: connected ? theme.green : theme.red }}>
              {connected ? "connected" : "connecting..."}
            </span>
          </div>
        </div>

        {/* Stats */}
        <div style={{ display: "flex", gap: 12, marginBottom: 20 }}>
          <StatCard label="Total Sent"      value={stats.totalSent}   color={theme.blue} />
          <StatCard label="Pushed Live"     value={stats.totalPushed} color={theme.purple} />
          <StatCard label="Delivered"       value={delivered}         color={theme.green} />
          <StatCard label="Failed / Retry"  value={failed}            color={theme.yellow} />
          <StatCard label="Dead Letter"     value={dlq}               color={theme.red} />
        </div>

        {/* Main grid */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 16 }}>

          {/* Send form */}
          <div style={{ background: theme.surface, border: `1px solid ${theme.border}`,
            borderRadius: 16, padding: 20 }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: theme.muted,
              textTransform: "uppercase", letterSpacing: ".5px", marginBottom: 14 }}>
              Send Notification
            </div>
            <select value={form.type}
              onChange={e => setForm(f => ({ ...f, type: e.target.value }))}
              style={{ marginBottom: 10 }}>
              {["EMAIL","SMS","PUSH","WEBHOOK"].map(t => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
            <input placeholder="recipient" value={form.recipient}
              onChange={e => setForm(f => ({ ...f, recipient: e.target.value }))}
              style={{ marginBottom: 10 }}/>
            <input placeholder="subject" value={form.subject}
              onChange={e => setForm(f => ({ ...f, subject: e.target.value }))}
              style={{ marginBottom: 10 }}/>
            <input placeholder="payload" value={form.payload}
              onChange={e => setForm(f => ({ ...f, payload: e.target.value }))}
              onKeyDown={e => e.key === "Enter" && handleSend()}
              style={{ marginBottom: 12 }}/>
            <button onClick={handleSend} disabled={sending}
              style={{
                width: "100%", padding: 11, borderRadius: 8, border: "none",
                background: sending ? theme.surface2 : theme.purple,
                color: sending ? theme.muted : "#fff",
                fontWeight: 700, fontSize: 13, cursor: sending ? "default" : "pointer"
              }}>
              {sending ? "Sending..." : "SEND →  KAFKA → WEBSOCKET"}
            </button>
            {result && (
              <div className="fade" style={{
                marginTop: 10, padding: "8px 12px", borderRadius: 8, fontSize: 12,
                background: result.startsWith("✓") ? theme.green + "18" : theme.red + "18",
                color: result.startsWith("✓") ? theme.green : theme.red
              }}>{result}</div>
            )}
          </div>

          {/* Type distribution */}
          <div style={{ background: theme.surface, border: `1px solid ${theme.border}`,
            borderRadius: 16, padding: 20 }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: theme.muted,
              textTransform: "uppercase", letterSpacing: ".5px", marginBottom: 14 }}>
              Message Types
            </div>
            {pieData.length === 0
              ? <div style={{ color: theme.muted, fontSize: 13, marginTop: 40, textAlign: "center" }}>
                  Send a message to see distribution
                </div>
              : <ResponsiveContainer width="100%" height={180}>
                  <PieChart>
                    <Pie data={pieData} cx="50%" cy="50%" outerRadius={70}
                      dataKey="value" label={({ name, value }) => `${name} ${value}`}
                      labelLine={false}>
                      {pieData.map((entry, i) => (
                        <Cell key={i} fill={TYPE_COLORS[entry.name] || theme.purple}/>
                      ))}
                    </Pie>
                    <Tooltip contentStyle={{ background: theme.surface2,
                      border: `1px solid ${theme.border}`, borderRadius: 8 }}/>
                  </PieChart>
                </ResponsiveContainer>
            }
          </div>
        </div>

        {/* Activity chart */}
        <div style={{ background: theme.surface, border: `1px solid ${theme.border}`,
          borderRadius: 16, padding: 20, marginBottom: 16 }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: theme.muted,
            textTransform: "uppercase", letterSpacing: ".5px", marginBottom: 14 }}>
            Live Activity
          </div>
          <ResponsiveContainer width="100%" height={120}>
            <AreaChart data={chartData}>
              <defs>
                <linearGradient id="grad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%"  stopColor={theme.purple} stopOpacity={0.3}/>
                  <stop offset="95%" stopColor={theme.purple} stopOpacity={0}/>
                </linearGradient>
              </defs>
              <CartesianGrid stroke={theme.border} strokeDasharray="3 3" vertical={false}/>
              <XAxis hide/>
              <YAxis allowDecimals={false} tick={{ fill: theme.muted, fontSize: 11 }}
                axisLine={false} tickLine={false}/>
              <Tooltip contentStyle={{ background: theme.surface2,
                border: `1px solid ${theme.border}`, borderRadius: 8, fontSize: 12 }}/>
              <Area type="monotone" dataKey="count" stroke={theme.purple}
                fill="url(#grad)" strokeWidth={2} dot={false}/>
            </AreaChart>
          </ResponsiveContainer>
        </div>

        {/* Message log */}
        <div style={{ background: theme.surface, border: `1px solid ${theme.border}`,
          borderRadius: 16, padding: 20 }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: theme.muted,
            textTransform: "uppercase", letterSpacing: ".5px", marginBottom: 14 }}>
            Live Message Feed ({messages.length})
          </div>
          <div ref={logRef} style={{ maxHeight: 300, overflowY: "auto" }}>
            {messages.length === 0
              ? <div style={{ color: theme.muted, fontSize: 13 }}>
                  Waiting for messages...
                </div>
              : messages.map((m, i) => (
                <div key={m.messageId} className={i === 0 ? "fade" : ""}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "auto 1fr auto auto",
                    gap: 12, alignItems: "center",
                    padding: "8px 0",
                    borderBottom: `1px solid ${theme.border}`,
                    fontSize: 12
                  }}>
                  <span style={{
                    background: (TYPE_COLORS[m.type] || theme.purple) + "22",
                    color: TYPE_COLORS[m.type] || theme.purple,
                    border: `1px solid ${(TYPE_COLORS[m.type] || theme.purple)}44`,
                    borderRadius: 20, padding: "2px 8px", fontWeight: 600, fontSize: 10
                  }}>{m.type}</span>
                  <span style={{ color: theme.text, fontFamily: "monospace", fontSize: 11 }}>
                    {m.recipient}
                  </span>
                  <span style={{ color: theme.muted, fontFamily: "monospace", fontSize: 10 }}>
                    {m.messageId.slice(0, 8)}...
                  </span>
                  <span style={{
                    color: STATUS_COLORS[m.status] || theme.muted,
                    fontWeight: 600, fontSize: 10
                  }}>{m.status}</span>
                </div>
              ))
            }
          </div>
        </div>

        {/* DLQ alerts */}
        {alerts.length > 0 && (
          <div style={{ marginTop: 16, background: theme.red + "18",
            border: `1px solid ${theme.red}44`, borderRadius: 16, padding: 20 }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: theme.red,
              marginBottom: 10, textTransform: "uppercase" }}>Dead Letter Alerts</div>
            {alerts.map((a, i) => (
              <div key={i} style={{ fontSize: 12, color: theme.red,
                padding: "4px 0", borderBottom: `1px solid ${theme.red}22` }}>{a}</div>
            ))}
          </div>
        )}

      </div>
    </>
  );
}