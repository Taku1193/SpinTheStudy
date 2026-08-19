import { useEffect, useMemo, useState } from "react";
import {
  createRecord,
  deleteRecord,
  fetchAiEvaluation,
  fetchDailyRecords,
  fetchGenres,
  fetchRecords,
  fetchSummary,
  setAuthTokenProvider,
  updateGenres,
  updateRecord,
} from "./api";
import { getValidIdToken, isAuthConfigured, loadSession, signIn, signOut } from "./auth";
import {
  addDays,
  formatDateTime,
  formatDuration,
  formatTimerDuration,
  fromDateTimeLocalValue,
  getMonthGrid,
  getMonthRange,
  getWeekRange,
  getYearRange,
  groupRecordsByDate,
  toDateKey,
  toDateTimeLocalValue,
} from "./date";
import type { AiEvaluationResponse, RangeType, StudyRecord, SummaryResponse } from "./types";

type TabKey = "record" | "summary" | "cumulative" | "ai" | "settings";
type AggregateRangeKey = "week" | "month" | "year";

type DraftRecord = {
  startAt: string;
  endAt: string;
  genre: string;
  comment: string;
};

type GenreSlice = {
  genre: string;
  minutes: number;
  ratio: number;
  color: string;
};

type BarDatum = {
  label: string;
  tooltipLabel: string;
  minutes: number;
  count: number;
};

const emptySummary: SummaryResponse = {
  todayMinutes: 0,
  totalMinutes: 0,
  last7DaysMinutes: 0,
  last30DaysMinutes: 0,
};

const chartColors = ["#172033", "#d97706", "#0f766e", "#8b5cf6", "#dc2626", "#2563eb", "#7c3aed", "#6b7280"];

function getElapsedSeconds(startAt: string, endAt: string = new Date().toISOString()) {
  return Math.max(0, Math.floor((new Date(endAt).getTime() - new Date(startAt).getTime()) / 1000));
}

function getElapsedMinutes(startAt: string, endAt: string = new Date().toISOString()) {
  return Math.max(0, Math.floor((new Date(endAt).getTime() - new Date(startAt).getTime()) / 60000));
}

function getMonthLabel(date: Date) {
  return `${date.getFullYear()}年${date.getMonth() + 1}月`;
}

function getInitialDraft(startAt: string, endAt: string, genres: string[]): DraftRecord {
  return {
    startAt,
    endAt,
    genre: genres[0] ?? "その他",
    comment: "",
  };
}

function normalizeGenreOptions(genres: string[], current?: string) {
  const next = Array.from(new Set(genres));
  if (current && !next.includes(current)) {
    next.push(current);
  }
  const filtered = next.filter((genre) => genre !== "その他");
  return next.includes("その他") || current === "その他" ? [...filtered, "その他"] : filtered;
}

function getRangeRequest(range: AggregateRangeKey, baseDate: Date) {
  if (range === "week") {
    return getWeekRange(baseDate);
  }
  if (range === "month") {
    return getMonthRange(baseDate);
  }
  return getYearRange(baseDate);
}

function formatMonthDay(date: Date) {
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

function formatTooltipDate(date: Date) {
  const weekday = ["日", "月", "火", "水", "木", "金", "土"][date.getDay()];
  return `${toDateKey(date)} (${weekday})`;
}

function formatPiePercent(ratio: number) {
  return `${Math.round(ratio * 100)}%`;
}

function formatAxisHours(minutes: number) {
  const hours = minutes / 60;
  if (hours >= 10) {
    return `${Math.round(hours)}h`;
  }
  if (hours >= 1) {
    return `${hours.toFixed(1)}h`;
  }
  return `${minutes}m`;
}

function buildGenreSlices(records: StudyRecord[]): GenreSlice[] {
  const minutesByGenre = new Map<string, number>();
  for (const record of records) {
    minutesByGenre.set(record.genre, (minutesByGenre.get(record.genre) ?? 0) + record.durationMinutes);
  }

  const sorted = Array.from(minutesByGenre.entries())
    .map(([genre, minutes]) => ({ genre, minutes }))
    .sort((left, right) => right.minutes - left.minutes);
  const total = sorted.reduce((sum, item) => sum + item.minutes, 0);

  return sorted.map((item, index) => ({
    ...item,
    ratio: total === 0 ? 0 : item.minutes / total,
    color: chartColors[index % chartColors.length],
  }));
}

function buildBarData(records: StudyRecord[], range: AggregateRangeKey, baseDate: Date): BarDatum[] {
  if (range === "week") {
    const start = new Date(baseDate);
    const mondayOffset = (start.getDay() + 6) % 7;
    start.setDate(start.getDate() - mondayOffset);
    const minutesByDay = new Map<string, number>();
    const countByDay = new Map<string, number>();
    for (const record of records) {
      const key = toDateKey(new Date(record.startAt));
      minutesByDay.set(key, (minutesByDay.get(key) ?? 0) + record.durationMinutes);
      countByDay.set(key, (countByDay.get(key) ?? 0) + 1);
    }

    return Array.from({ length: 7 }, (_, index) => {
      const date = addDays(start, index);
      const key = toDateKey(date);
      return {
        label: formatMonthDay(date),
        tooltipLabel: formatTooltipDate(date),
        minutes: minutesByDay.get(key) ?? 0,
        count: countByDay.get(key) ?? 0,
      };
    });
  }

  if (range === "month") {
    const year = baseDate.getFullYear();
    const month = baseDate.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const minutesByDay = new Map<string, number>();
    const countByDay = new Map<string, number>();
    for (const record of records) {
      const key = toDateKey(new Date(record.startAt));
      minutesByDay.set(key, (minutesByDay.get(key) ?? 0) + record.durationMinutes);
      countByDay.set(key, (countByDay.get(key) ?? 0) + 1);
    }

    return Array.from({ length: daysInMonth }, (_, index) => {
      const date = new Date(year, month, index + 1);
      const key = toDateKey(date);
      return {
        label: `${index + 1}`,
        tooltipLabel: formatTooltipDate(date),
        minutes: minutesByDay.get(key) ?? 0,
        count: countByDay.get(key) ?? 0,
      };
    });
  }

  const year = baseDate.getFullYear();
  const minutesByMonth = new Map<number, number>();
  const countByMonth = new Map<number, number>();
  for (const record of records) {
    const date = new Date(record.startAt);
    const month = date.getFullYear() === year ? date.getMonth() : -1;
    if (month >= 0) {
      minutesByMonth.set(month, (minutesByMonth.get(month) ?? 0) + record.durationMinutes);
      countByMonth.set(month, (countByMonth.get(month) ?? 0) + 1);
    }
  }

  return Array.from({ length: 12 }, (_, index) => ({
    label: `${index + 1}`,
    tooltipLabel: `${year}-${String(index + 1).padStart(2, "0")}`,
    minutes: minutesByMonth.get(index) ?? 0,
    count: countByMonth.get(index) ?? 0,
  }));
}

function getAggregateTitle(range: AggregateRangeKey, baseDate: Date) {
  if (range === "week") {
    const bounds = getWeekRange(baseDate);
    return `${bounds.from} - ${bounds.to}`;
  }
  if (range === "month") {
    return `${baseDate.getFullYear()}年${baseDate.getMonth() + 1}月`;
  }
  return `${baseDate.getFullYear()}年`;
}

function getSelectedDateDraft(dateKey: string, genres: string[]): DraftRecord {
  const startAt = new Date(`${dateKey}T09:00`);
  const endAt = new Date(`${dateKey}T10:00`);
  return getInitialDraft(startAt.toISOString(), endAt.toISOString(), genres);
}

function polarToCartesian(cx: number, cy: number, radius: number, angleInDegrees: number) {
  const angleInRadians = ((angleInDegrees - 90) * Math.PI) / 180.0;
  return {
    x: cx + radius * Math.cos(angleInRadians),
    y: cy + radius * Math.sin(angleInRadians),
  };
}

function describeArc(cx: number, cy: number, radius: number, startAngle: number, endAngle: number) {
  const start = polarToCartesian(cx, cy, radius, endAngle);
  const end = polarToCartesian(cx, cy, radius, startAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? "0" : "1";
  return [`M ${cx} ${cy}`, `L ${start.x} ${start.y}`, `A ${radius} ${radius} 0 ${largeArcFlag} 0 ${end.x} ${end.y}`, "Z"].join(" ");
}

function PieChart({
  title,
  subtitle,
  data,
}: {
  title: string;
  subtitle?: string;
  data: GenreSlice[];
}) {
  const totalMinutes = data.reduce((sum, item) => sum + item.minutes, 0);
  let currentAngle = 0;

  return (
    <section className="chart-card">
      <div className="section-head chart-head">
        <div>
          <h3>{title}</h3>
          {subtitle ? <p className="help-text">{subtitle}</p> : null}
        </div>
        <span className="badge">{formatDuration(totalMinutes)}</span>
      </div>
      {data.length === 0 ? (
        <p className="empty-state">この期間の記録はありません。</p>
      ) : (
        <div className="pie-layout">
          <div className="pie-wrap">
            <svg viewBox="0 0 220 220" className="pie-chart" aria-label={title} role="img">
              <circle cx="110" cy="110" r="86" fill="#edf2f7" />
              {data.map((slice) => {
                const sliceAngle = slice.ratio * 360;
                const startAngle = currentAngle;
                const endAngle = currentAngle + sliceAngle;
                currentAngle = endAngle;

                if (slice.ratio >= 0.9999) {
                  return <circle key={slice.genre} cx="110" cy="110" r="86" fill={slice.color} />;
                }

                return <path key={slice.genre} d={describeArc(110, 110, 86, startAngle, endAngle)} fill={slice.color} />;
              })}
              <circle cx="110" cy="110" r="52" fill="rgba(255,255,255,0.94)" />
              <text x="110" y="102" textAnchor="middle" className="pie-center-label">
                合計
              </text>
              <text x="110" y="124" textAnchor="middle" className="pie-center-value">
                {formatDuration(totalMinutes)}
              </text>
            </svg>
          </div>
          <div className="legend-list">
            {data.map((slice) => (
              <div key={slice.genre} className="legend-item">
                <span className="legend-swatch" style={{ backgroundColor: slice.color }} />
                <div>
                  <strong>{slice.genre}</strong>
                  <p>
                    {formatDuration(slice.minutes)} / {formatPiePercent(slice.ratio)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function BarChart({
  title,
  subtitle,
  data,
  unitLabel,
}: {
  title: string;
  subtitle?: string;
  data: BarDatum[];
  unitLabel?: string;
}) {
  const maxMinutes = Math.max(...data.map((item) => item.minutes), 0);
  const axisMax = maxMinutes === 0 ? 60 : Math.ceil(maxMinutes / 60) * 60;
  const ticks = [axisMax, Math.round(axisMax * 0.75), Math.round(axisMax * 0.5), Math.round(axisMax * 0.25), 0];
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const activeItem = activeIndex === null ? null : data[activeIndex];

  return (
    <section className="chart-card">
      <div className="section-head chart-head">
        <div>
          <h3>{title}</h3>
          {subtitle ? <p className="help-text">{subtitle}</p> : null}
        </div>
        {unitLabel ? <span className="badge">{unitLabel}</span> : null}
      </div>
      <div className="bar-chart">
        <div className="bar-axis">
          {ticks.map((tick) => (
            <span key={tick}>{formatAxisHours(tick)}</span>
          ))}
        </div>
        <div className="bar-tooltip-area">
          {activeItem ? (
            <div className="bar-tooltip" role="status" aria-live="polite">
              <strong>{activeItem.tooltipLabel}</strong>
              <span>{activeItem.count}件</span>
              <span>合計 {formatDuration(activeItem.minutes)}</span>
            </div>
          ) : null}
        </div>
        <div className="bar-stage">
          <div className="bar-grid-lines">
            {ticks.map((tick) => (
              <span key={tick} />
            ))}
          </div>
          <div className="bar-series">
            {data.map((item, index) => {
              const height = axisMax === 0 ? 0 : (item.minutes / axisMax) * 100;
              return (
                <div key={item.label} className="bar-group">
                  <div
                    className={activeIndex === index ? "bar-track active" : "bar-track"}
                    onMouseEnter={() => setActiveIndex(index)}
                    onMouseLeave={() => setActiveIndex((current) => (current === index ? null : current))}
                    onFocus={() => setActiveIndex(index)}
                    onBlur={() => setActiveIndex((current) => (current === index ? null : current))}
                    tabIndex={0}
                  >
                    <div className="bar-fill" style={{ height: `${Math.max(height, item.minutes > 0 ? 4 : 0)}%` }} />
                  </div>
                  <span className="bar-label">{item.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

export default function App() {
  const authConfigured = isAuthConfigured();
  const [tab, setTab] = useState<TabKey>("record");
  const [authState, setAuthState] = useState<"loading" | "signed_out" | "signed_in">("loading");
  const [authEmail, setAuthEmail] = useState("");
  const [summary, setSummary] = useState<SummaryResponse>(emptySummary);
  const [monthlyRecords, setMonthlyRecords] = useState<StudyRecord[]>([]);
  const [selectedDate, setSelectedDate] = useState<string>(toDateKey(new Date()));
  const [dailyRecords, setDailyRecords] = useState<StudyRecord[]>([]);
  const [recentThirtyRecords, setRecentThirtyRecords] = useState<StudyRecord[]>([]);
  const [cumulativeRange, setCumulativeRange] = useState<AggregateRangeKey>("week");
  const [cumulativeRecords, setCumulativeRecords] = useState<StudyRecord[]>([]);
  const [manualDraftRecord, setManualDraftRecord] = useState<DraftRecord | null>(null);
  const [timerStartAt, setTimerStartAt] = useState<string | null>(null);
  const [timerSeconds, setTimerSeconds] = useState(0);
  const [draftRecord, setDraftRecord] = useState<DraftRecord | null>(null);
  const [editingRecord, setEditingRecord] = useState<StudyRecord | null>(null);
  const [monthCursor, setMonthCursor] = useState<Date>(new Date());
  const [aiRangeType, setAiRangeType] = useState<RangeType>("today");
  const [aiResult, setAiResult] = useState<AiEvaluationResponse | null>(null);
  const [loadingMessage, setLoadingMessage] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string>("");
  const [genres, setGenres] = useState<string[]>(["その他"]);
  const [newGenre, setNewGenre] = useState("");
  const [cumulativeBaseDate, setCumulativeBaseDate] = useState<string>(toDateKey(new Date()));

  const monthRange = useMemo(() => {
    const first = new Date(monthCursor.getFullYear(), monthCursor.getMonth(), 1);
    const last = new Date(monthCursor.getFullYear(), monthCursor.getMonth() + 1, 0);
    return { from: toDateKey(first), to: toDateKey(last) };
  }, [monthCursor]);

  const calendarDates = useMemo(() => getMonthGrid(monthCursor), [monthCursor]);
  const markedDateSet = useMemo(() => groupRecordsByDate(monthlyRecords), [monthlyRecords]);
  const genreOptions = useMemo(() => normalizeGenreOptions(genres), [genres]);
  const editingGenreOptions = useMemo(
    () => normalizeGenreOptions(genres, editingRecord?.genre),
    [genres, editingRecord?.genre],
  );
  const heroGenreSlices = useMemo(() => buildGenreSlices(recentThirtyRecords), [recentThirtyRecords]);
  const cumulativeGenreSlices = useMemo(() => buildGenreSlices(cumulativeRecords), [cumulativeRecords]);
  const cumulativeBarData = useMemo(
    () => buildBarData(cumulativeRecords, cumulativeRange, new Date(`${cumulativeBaseDate}T00:00:00`)),
    [cumulativeBaseDate, cumulativeRange, cumulativeRecords],
  );

  async function loadSummaryData() {
    const nextSummary = await fetchSummary();
    setSummary(nextSummary);
  }

  async function loadMonthlyData() {
    const response = await fetchRecords(monthRange.from, monthRange.to);
    setMonthlyRecords(response.records);
  }

  async function loadDailyData(date: string) {
    const response = await fetchDailyRecords(date);
    setDailyRecords(response.records);
  }

  async function loadGenreData() {
    const response = await fetchGenres();
    setGenres(normalizeGenreOptions(response.genres));
  }

  async function loadRecentThirtyDaysData() {
    const range = (() => {
      const today = new Date();
      const start = new Date(today);
      start.setDate(today.getDate() - 29);
      return { from: toDateKey(start), to: toDateKey(today) };
    })();
    const response = await fetchRecords(range.from, range.to);
    setRecentThirtyRecords(response.records);
  }

  async function loadCumulativeData(range = cumulativeRange) {
    const request = getRangeRequest(range, new Date(`${cumulativeBaseDate}T00:00:00`));
    const response = await fetchRecords(request.from, request.to);
    setCumulativeRecords(response.records);
  }

  async function refreshDashboard(targetDate = selectedDate) {
    setLoadingMessage("データを更新しています...");
    setErrorMessage("");
    try {
      await Promise.all([
        loadSummaryData(),
        loadMonthlyData(),
        loadDailyData(targetDate),
        loadGenreData(),
        loadRecentThirtyDaysData(),
      ]);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "データ取得に失敗しました。");
    } finally {
      setLoadingMessage("");
    }
  }

  useEffect(() => {
    setAuthTokenProvider(async () => getValidIdToken());
    void (async () => {
      if (!authConfigured) {
        setAuthState("signed_out");
        return;
      }
      setLoadingMessage("ログイン状態を確認しています...");
      try {
        const session = await loadSession();
        if (!session) {
          setAuthState("signed_out");
          setAuthEmail("");
          return;
        }
        setAuthState("signed_in");
        setAuthEmail(session.email ?? "");
        await refreshDashboard();
      } catch (error) {
        setAuthState("signed_out");
        setAuthEmail("");
        setErrorMessage(error instanceof Error ? error.message : "認証に失敗しました。");
      } finally {
        setLoadingMessage("");
      }
    })();
  }, []);

  useEffect(() => {
    if (authState !== "signed_in") {
      return;
    }
    void (async () => {
      setLoadingMessage("カレンダーを更新しています...");
      try {
        await loadMonthlyData();
      } catch (error) {
        setErrorMessage(error instanceof Error ? error.message : "カレンダー取得に失敗しました。");
      } finally {
        setLoadingMessage("");
      }
    })();
  }, [monthRange.from, monthRange.to]);

  useEffect(() => {
    if (authState !== "signed_in") {
      return;
    }
    void (async () => {
      setLoadingMessage("日別記録を取得しています...");
      try {
        await loadDailyData(selectedDate);
      } catch (error) {
        setErrorMessage(error instanceof Error ? error.message : "日別記録の取得に失敗しました。");
      } finally {
        setLoadingMessage("");
      }
    })();
  }, [selectedDate]);

  useEffect(() => {
    if (authState !== "signed_in") {
      return;
    }
    if (tab !== "cumulative") {
      return;
    }
    void (async () => {
      setLoadingMessage("累積データを取得しています...");
      try {
        await loadCumulativeData(cumulativeRange);
      } catch (error) {
        setErrorMessage(error instanceof Error ? error.message : "累積データの取得に失敗しました。");
      } finally {
        setLoadingMessage("");
      }
    })();
  }, [cumulativeBaseDate, cumulativeRange, tab]);

  useEffect(() => {
    if (!timerStartAt) {
      return;
    }
    const timerId = window.setInterval(() => {
      setTimerSeconds(getElapsedSeconds(timerStartAt));
    }, 1000);
    return () => window.clearInterval(timerId);
  }, [timerStartAt]);

  function handleStartStudy() {
    const startAt = new Date().toISOString();
    setTimerStartAt(startAt);
    setTimerSeconds(0);
    setDraftRecord(null);
    setErrorMessage("");
  }

  function handleStopStudy() {
    if (!timerStartAt) {
      return;
    }
    const endAt = new Date().toISOString();
    setDraftRecord(getInitialDraft(timerStartAt, endAt, genreOptions));
    setTimerStartAt(null);
  }

  async function handleSaveRecord() {
    if (!draftRecord) {
      return;
    }
    setLoadingMessage("学習記録を保存しています...");
    setErrorMessage("");
    try {
      await createRecord(draftRecord);
      setDraftRecord(null);
      setTimerSeconds(0);
      await refreshDashboard();
      if (tab === "cumulative") {
        await loadCumulativeData(cumulativeRange);
      }
      setTab("summary");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "保存に失敗しました。");
    } finally {
      setLoadingMessage("");
    }
  }

  async function handleSaveManualRecord() {
    if (!manualDraftRecord) {
      return;
    }
    setLoadingMessage("学習記録を保存しています...");
    setErrorMessage("");
    try {
      await createRecord(manualDraftRecord);
      setManualDraftRecord(null);
      await refreshDashboard(selectedDate);
      if (tab === "cumulative") {
        await loadCumulativeData(cumulativeRange);
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "保存に失敗しました。");
    } finally {
      setLoadingMessage("");
    }
  }

  async function handleUpdateRecord() {
    if (!editingRecord) {
      return;
    }
    setLoadingMessage("学習記録を更新しています...");
    setErrorMessage("");
    try {
      await updateRecord(editingRecord.recordId, {
        startAt: editingRecord.startAt,
        endAt: editingRecord.endAt,
        genre: editingRecord.genre,
        comment: editingRecord.comment,
      });
      setEditingRecord(null);
      await refreshDashboard(selectedDate);
      if (tab === "cumulative") {
        await loadCumulativeData(cumulativeRange);
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "更新に失敗しました。");
    } finally {
      setLoadingMessage("");
    }
  }

  async function handleDeleteRecord(recordId: string) {
    const confirmed = window.confirm("この学習記録を削除しますか？");
    if (!confirmed) {
      return;
    }
    setLoadingMessage("学習記録を削除しています...");
    setErrorMessage("");
    try {
      await deleteRecord(recordId);
      await refreshDashboard(selectedDate);
      if (tab === "cumulative") {
        await loadCumulativeData(cumulativeRange);
      }
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "削除に失敗しました。");
    } finally {
      setLoadingMessage("");
    }
  }

  async function handleAiEvaluation() {
    setLoadingMessage("AI に評価を依頼しています...");
    setErrorMessage("");
    setAiResult(null);
    try {
      const result = await fetchAiEvaluation(aiRangeType);
      setAiResult(result);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "AI 評価に失敗しました。");
    } finally {
      setLoadingMessage("");
    }
  }

  async function handleSaveGenres() {
    setLoadingMessage("ジャンル設定を保存しています...");
    setErrorMessage("");
    try {
      const response = await updateGenres(genres);
      setGenres(normalizeGenreOptions(response.genres));
      setNewGenre("");
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "ジャンル設定の保存に失敗しました。");
    } finally {
      setLoadingMessage("");
    }
  }

  function handleAddGenre() {
    const normalized = newGenre.trim();
    if (!normalized) {
      return;
    }
    setGenres((current) => normalizeGenreOptions([...current, normalized]));
    setNewGenre("");
  }

  function handleRemoveGenre(targetGenre: string) {
    if (targetGenre === "その他") {
      return;
    }
    setGenres((current) => normalizeGenreOptions(current.filter((genre) => genre !== targetGenre)));
  }

  function handleReloadPage() {
    window.location.reload();
  }

  const draftDuration = draftRecord ? getElapsedMinutes(draftRecord.startAt, draftRecord.endAt) : 0;

  if (!authConfigured) {
    return (
      <div className="app-shell">
        <section className="auth-card">
          <h1>SpinTheStudy</h1>
          <p className="help-text">Cognito の設定が不足しています。`VITE_COGNITO_DOMAIN` と `VITE_COGNITO_CLIENT_ID` を設定してください。</p>
        </section>
      </div>
    );
  }

  if (authState !== "signed_in") {
    return (
      <div className="app-shell">
        <section className="auth-card">
          <p className="eyebrow">Sign In Required</p>
          <h1>SpinTheStudy</h1>
          <p className="help-text">学習記録はアカウントごとに分離されます。Cognito でログインしてください。</p>
          {errorMessage ? <div className="notice error">{errorMessage}</div> : null}
          {loadingMessage ? <div className="notice info">{loadingMessage}</div> : null}
          <div className="action-row roomy-row">
            <button className="primary" onClick={() => void signIn()}>
              ログイン / 新規登録
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="hero">
        <div className="hero-main">
          <p className="eyebrow">Study Tracker With AI</p>
          <h1>SpinTheStudy</h1>
          <div className="hero-summary-grid">
            <div className="stat-card accent">
              <span>総学習時間</span>
              <strong>{formatDuration(summary.totalMinutes)}</strong>
            </div>
            <div className="stat-card">
              <span>今日</span>
              <strong>{formatDuration(summary.todayMinutes)}</strong>
            </div>
            <div className="stat-card">
              <span>直近7日</span>
              <strong>{formatDuration(summary.last7DaysMinutes)}</strong>
            </div>
          </div>
        </div>
        <div className="hero-chart-card">
          <PieChart title="直近30日のジャンル割合" subtitle="学習時間ベース" data={heroGenreSlices} />
        </div>
      </header>

      <div className="tabs-row">
        <nav className="tabs">
          <button className={tab === "record" ? "tab active" : "tab"} onClick={() => setTab("record")}>
            計測
          </button>
          <button className={tab === "summary" ? "tab active" : "tab"} onClick={() => setTab("summary")}>
            学習記録
          </button>
          <button className={tab === "cumulative" ? "tab active" : "tab"} onClick={() => setTab("cumulative")}>
            累積確認
          </button>
          <button className={tab === "ai" ? "tab active" : "tab"} onClick={() => setTab("ai")}>
            AI評価
          </button>
          <button className={tab === "settings" ? "tab active" : "tab"} onClick={() => setTab("settings")}>
            設定
          </button>
        </nav>
        <button className="ghost reload-button" onClick={handleReloadPage}>
          再読み込み
        </button>
      </div>

      {loadingMessage ? <div className="notice info">{loadingMessage}</div> : null}
      {errorMessage ? <div className="notice error">{errorMessage}</div> : null}

      {tab === "record" ? (
        <section className="panel two-column">
          <div className="section-card spacious-card">
            <h2>タイマー</h2>
            <p className="timer-value">{formatTimerDuration(timerSeconds)}</p>
            <p className="help-text">秒以下は切り捨てて、分単位で記録します。</p>
            <div className="action-row roomy-row">
              <button className="primary" onClick={handleStartStudy} disabled={Boolean(timerStartAt)}>
                学習開始
              </button>
              <button className="secondary" onClick={handleStopStudy} disabled={!timerStartAt}>
                学習終了
              </button>
            </div>
          </div>

          <div className="section-card spacious-card">
            <h2>保存フォーム</h2>
            {draftRecord ? (
              <>
                <div className="record-preview">
                  <span>開始: {new Date(draftRecord.startAt).toLocaleString("ja-JP")}</span>
                  <span>終了: {new Date(draftRecord.endAt).toLocaleString("ja-JP")}</span>
                  <span>学習時間: {formatDuration(draftDuration)}</span>
                </div>
                <label>
                  ジャンル
                  <select
                    value={draftRecord.genre}
                    onChange={(event) =>
                      setDraftRecord((current) => (current ? { ...current, genre: event.target.value } : current))
                    }
                  >
                    {genreOptions.map((genre) => (
                      <option key={genre} value={genre}>
                        {genre}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  コメント
                  <textarea
                    value={draftRecord.comment}
                    onChange={(event) =>
                      setDraftRecord((current) => (current ? { ...current, comment: event.target.value } : current))
                    }
                    placeholder="何を学習したか"
                    rows={4}
                  />
                </label>
                <div className="action-row roomy-row">
                  <button className="primary" onClick={handleSaveRecord}>
                    保存
                  </button>
                  <button className="ghost" onClick={() => setDraftRecord(null)}>
                    キャンセル
                  </button>
                </div>
              </>
            ) : (
              <p className="empty-state">学習終了後に保存フォームが表示されます。</p>
            )}
          </div>
        </section>
      ) : null}

      {tab === "summary" ? (
        <section className="panel">
          <div className="summary-layout">
            <div className="section-card compact-card">
              <div className="section-head">
                <h2>カレンダー</h2>
                <div className="calendar-nav">
                  <button
                    className="ghost"
                    onClick={() => setMonthCursor(new Date(monthCursor.getFullYear(), monthCursor.getMonth() - 1, 1))}
                  >
                    前月
                  </button>
                  <strong>{getMonthLabel(monthCursor)}</strong>
                  <button
                    className="ghost"
                    onClick={() => setMonthCursor(new Date(monthCursor.getFullYear(), monthCursor.getMonth() + 1, 1))}
                  >
                    次月
                  </button>
                </div>
              </div>
              <div className="weekday-row">
                {["日", "月", "火", "水", "木", "金", "土"].map((weekday) => (
                  <span key={weekday}>{weekday}</span>
                ))}
              </div>
              <div className="calendar-grid compact-calendar">
                {calendarDates.map((date) => {
                  const key = toDateKey(date);
                  const inMonth = date.getMonth() === monthCursor.getMonth();
                  const selected = key === selectedDate;
                  const marked = markedDateSet.has(key);
                  return (
                    <button
                      key={key}
                      className={[
                        "calendar-day",
                        inMonth ? "" : "muted",
                        selected ? "selected" : "",
                        marked ? "marked" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      onClick={() => setSelectedDate(key)}
                    >
                      <span>{date.getDate()}</span>
                      {marked ? <i /> : null}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="section-card details-card">
              <div className="section-head">
                <h2>{selectedDate} の記録</h2>
                <div className="section-actions">
                  <span className="badge">{dailyRecords.length}件</span>
                  <button
                    className="secondary"
                    onClick={() => setManualDraftRecord(getSelectedDateDraft(selectedDate, genreOptions))}
                  >
                    新規追加
                  </button>
                </div>
              </div>
              {dailyRecords.length === 0 ? (
                <p className="empty-state">この日の学習記録はありません。</p>
              ) : (
                <div className="record-list scroll-area">
                  {dailyRecords.map((record) => (
                    <article key={record.recordId} className="record-item">
                      <div className="record-meta">
                        <strong>{formatDuration(record.durationMinutes)}</strong>
                        <span>
                          {formatDateTime(record.startAt)} - {formatDateTime(record.endAt)}
                        </span>
                      </div>
                      <div className="record-body">
                        <p>ジャンル: {record.genre}</p>
                        <p>コメント: {record.comment || "なし"}</p>
                      </div>
                      <div className="action-row roomy-row">
                        <button className="secondary" onClick={() => setEditingRecord(record)}>
                          修正
                        </button>
                        <button className="danger" onClick={() => handleDeleteRecord(record.recordId)}>
                          削除
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      ) : null}

      {tab === "cumulative" ? (
        <section className="panel">
          <div className="section-card spacious-card">
            <div className="section-head stacked-on-mobile">
              <div>
                <h2>累積確認</h2>
                <p className="help-text">
                  {getAggregateTitle(cumulativeRange, new Date(`${cumulativeBaseDate}T00:00:00`))} の学習状況を集計しています。
                </p>
              </div>
              <div className="aggregate-controls">
                <label className="compact-label">
                  基準日
                  <input
                    type="date"
                    value={cumulativeBaseDate}
                    onChange={(event) => setCumulativeBaseDate(event.target.value)}
                  />
                </label>
                <div className="segment-control">
                  <button
                    className={cumulativeRange === "week" ? "tab active" : "tab"}
                    onClick={() => setCumulativeRange("week")}
                  >
                    週
                  </button>
                  <button
                    className={cumulativeRange === "month" ? "tab active" : "tab"}
                    onClick={() => setCumulativeRange("month")}
                  >
                    月
                  </button>
                  <button
                    className={cumulativeRange === "year" ? "tab active" : "tab"}
                    onClick={() => setCumulativeRange("year")}
                  >
                    年
                  </button>
                </div>
              </div>
            </div>
            <div className="analytics-layout">
              <BarChart
                title="学習時間の推移"
                subtitle={cumulativeRange === "year" ? "横軸: 月" : cumulativeRange === "month" ? "横軸: 日" : "横軸: 日付"}
                unitLabel={cumulativeRange === "year" ? "時間/月" : cumulativeRange === "month" ? "時間/日" : undefined}
                data={cumulativeBarData}
              />
              <PieChart title="ジャンル割合" subtitle="選択期間の学習時間ベース" data={cumulativeGenreSlices} />
            </div>
          </div>
        </section>
      ) : null}

      {tab === "ai" ? (
        <section className="panel">
          <div className="section-card spacious-card">
            <h2>AI評価</h2>
            <div className="action-row roomy-row">
              <select value={aiRangeType} onChange={(event) => setAiRangeType(event.target.value as RangeType)}>
                <option value="today">今日</option>
                <option value="last7days">直近7日</option>
                <option value="last30days">直近30日</option>
                <option value="all">全記録</option>
              </select>
              <button className="primary" onClick={handleAiEvaluation}>
                評価する
              </button>
            </div>
            {!aiResult ? <p className="empty-state">対象期間を選んで AI 評価を実行してください。</p> : null}
            {aiResult && "message" in aiResult ? <div className="notice info">{aiResult.message}</div> : null}
            {aiResult && !("message" in aiResult) ? (
              <div className="ai-result">
                <section>
                  <h3>総評</h3>
                  <p>{aiResult.summary}</p>
                </section>
                <section>
                  <h3>良かった点</h3>
                  <ul>{aiResult.goodPoints.map((item) => <li key={item}>{item}</li>)}</ul>
                </section>
                <section>
                  <h3>改善点</h3>
                  <ul>{aiResult.improvements.map((item) => <li key={item}>{item}</li>)}</ul>
                </section>
                <section>
                  <h3>具体的なアクション</h3>
                  <ul>{aiResult.actions.map((item) => <li key={item}>{item}</li>)}</ul>
                </section>
                <section>
                  <h3>次に学習するおすすめ</h3>
                  <p>{aiResult.nextRecommendation}</p>
                </section>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      {tab === "settings" ? (
        <section className="panel">
          <div className="section-card spacious-card">
            <h2>アカウント</h2>
            <p className="help-text">現在のログイン: {authEmail || "ログイン中"}</p>
            <div className="action-row roomy-row">
              <button className="ghost" onClick={() => signOut()}>
                ログアウト
              </button>
            </div>
          </div>

          <div className="section-card spacious-card">
            <h2>ジャンル設定</h2>
            <p className="help-text">学習記録タブのプルダウン候補をここで管理します。</p>
            <div className="settings-row">
              <input
                value={newGenre}
                onChange={(event) => setNewGenre(event.target.value)}
                placeholder="新しいジャンルを追加"
              />
              <button className="secondary" onClick={handleAddGenre}>
                追加
              </button>
            </div>
            <div className="tag-list spacious-block">
              {genres.map((genre) => (
                <div key={genre} className="tag-item">
                  <span>{genre}</span>
                  <button className="ghost small-button" onClick={() => handleRemoveGenre(genre)} disabled={genre === "その他"}>
                    削除
                  </button>
                </div>
              ))}
            </div>
            <div className="action-row roomy-row settings-save-row">
              <button className="primary" onClick={handleSaveGenres}>
                設定を保存
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {editingRecord ? (
        <div className="modal-backdrop">
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="edit-record-title">
            <div className="section-head">
              <h2 id="edit-record-title">学習記録を修正</h2>
              <button className="ghost" onClick={() => setEditingRecord(null)}>
                閉じる
              </button>
            </div>
            <label>
              開始時刻
              <input
                type="datetime-local"
                value={toDateTimeLocalValue(editingRecord.startAt)}
                onChange={(event) =>
                  setEditingRecord((current) =>
                    current ? { ...current, startAt: fromDateTimeLocalValue(event.target.value) } : current,
                  )
                }
              />
            </label>
            <label>
              終了時刻
              <input
                type="datetime-local"
                value={toDateTimeLocalValue(editingRecord.endAt)}
                onChange={(event) =>
                  setEditingRecord((current) =>
                    current ? { ...current, endAt: fromDateTimeLocalValue(event.target.value) } : current,
                  )
                }
              />
            </label>
            <label>
              ジャンル
              <select
                value={editingRecord.genre}
                onChange={(event) =>
                  setEditingRecord((current) => (current ? { ...current, genre: event.target.value } : current))
                }
              >
                {editingGenreOptions.map((genre) => (
                  <option key={genre} value={genre}>
                    {genre}
                  </option>
                ))}
              </select>
            </label>
            <label>
              コメント
              <textarea
                rows={4}
                value={editingRecord.comment}
                onChange={(event) =>
                  setEditingRecord((current) => (current ? { ...current, comment: event.target.value } : current))
                }
              />
            </label>
            <div className="action-row roomy-row">
              <button className="primary" onClick={handleUpdateRecord}>
                保存
              </button>
              <button className="ghost" onClick={() => setEditingRecord(null)}>
                キャンセル
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {manualDraftRecord ? (
        <div className="modal-backdrop">
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="add-record-title">
            <div className="section-head">
              <h2 id="add-record-title">学習記録を新規追加</h2>
              <button className="ghost" onClick={() => setManualDraftRecord(null)}>
                閉じる
              </button>
            </div>
            <label>
              開始時刻
              <input
                type="datetime-local"
                value={toDateTimeLocalValue(manualDraftRecord.startAt)}
                onChange={(event) =>
                  setManualDraftRecord((current) =>
                    current ? { ...current, startAt: fromDateTimeLocalValue(event.target.value) } : current,
                  )
                }
              />
            </label>
            <label>
              終了時刻
              <input
                type="datetime-local"
                value={toDateTimeLocalValue(manualDraftRecord.endAt)}
                onChange={(event) =>
                  setManualDraftRecord((current) =>
                    current ? { ...current, endAt: fromDateTimeLocalValue(event.target.value) } : current,
                  )
                }
              />
            </label>
            <label>
              ジャンル
              <select
                value={manualDraftRecord.genre}
                onChange={(event) =>
                  setManualDraftRecord((current) => (current ? { ...current, genre: event.target.value } : current))
                }
              >
                {genreOptions.map((genre) => (
                  <option key={genre} value={genre}>
                    {genre}
                  </option>
                ))}
              </select>
            </label>
            <label>
              コメント
              <textarea
                rows={4}
                value={manualDraftRecord.comment}
                onChange={(event) =>
                  setManualDraftRecord((current) => (current ? { ...current, comment: event.target.value } : current))
                }
              />
            </label>
            <div className="action-row roomy-row">
              <button className="primary" onClick={handleSaveManualRecord}>
                保存
              </button>
              <button className="ghost" onClick={() => setManualDraftRecord(null)}>
                キャンセル
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
