"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";

type Settings = {
  starting_balance: number;
  savings_goal: number;
  salary: number;
  rent_income: number;
  monthly_savings_target: number;
  target_date: string;
  fixed_payments: number;
  living_expenses: number;
};

type Tx = {
  id: string;
  transaction_date: string;
  type: "income" | "expense";
  category: string;
  amount: number;
  comment: string;
};

const OWNER_EMAIL = "kairzhar@gmail.com";

const defaults: Settings = {
  starting_balance: 2000000,
  savings_goal: 9490000,
  salary: 1300000,
  rent_income: 300000,
  monthly_savings_target: 600000,
  target_date: "2027-08-31",
  fixed_payments: 357000,
  living_expenses: 450000
};

const money = (n: number) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 }).format(Number(n) || 0) + " ₸";

export default function Home() {
  const [session, setSession] = useState<any>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [settings, setSettings] = useState<Settings>(defaults);
  const [transactions, setTransactions] = useState<Tx[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [authMode, setAuthMode] = useState<"login" | "signup">("login");
  const [txType, setTxType] = useState<"income" | "expense">("expense");
  const [category, setCategory] = useState("Прочее");
  const [amount, setAmount] = useState("");
  const [comment, setComment] = useState("");

  const loadData = useCallback(async (userId: string) => {
    const [s, t] = await Promise.all([
      supabase.from("finance_settings").select("*").eq("user_id", userId).maybeSingle(),
      supabase.from("transactions").select("*").eq("user_id", userId).order("transaction_date", { ascending: false }).limit(30)
    ]);
    if (s.data) setSettings({ ...defaults, ...s.data });
    else await supabase.from("finance_settings").upsert({ user_id: userId, ...defaults });
    if (t.data) setTransactions(t.data as Tx[]);
    if (s.error) setMessage("Не удалось загрузить настройки: " + s.error.message);
    if (t.error) setMessage("Не удалось загрузить операции: " + t.error.message);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      if (data.session?.user?.email?.toLowerCase() === OWNER_EMAIL) {
        setSession(data.session);
        loadData(data.session.user.id).finally(() => setLoading(false));
      } else if (data.session) {
        await supabase.auth.signOut();
        setSession(null);
        setLoading(false);
      } else setLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => {
      if (next?.user?.email?.toLowerCase() === OWNER_EMAIL) {
        setSession(next);
        loadData(next.user.id);
      } else {
        setSession(null);
        setTransactions([]);
        setSettings(defaults);
        if (next?.user) supabase.auth.signOut();
      }
    });
    return () => listener.subscription.unsubscribe();
  }, [loadData]);

  const totals = useMemo(() => {
    const income = transactions.filter(x => x.type === "income").reduce((a,x) => a + Number(x.amount),0);
    const expense = transactions.filter(x => x.type === "expense").reduce((a,x) => a + Number(x.amount),0);
    return { income, expense };
  }, [transactions]);

  const currentBalance = Number(settings.starting_balance) + totals.income - totals.expense;
  const progress = Math.min(100, Math.max(0, currentBalance / Math.max(1, Number(settings.savings_goal)) * 100));
  const monthlyFree = Number(settings.salary) + Number(settings.rent_income) - Number(settings.fixed_payments) - Number(settings.living_expenses);

  async function authenticate() {
    if (email.trim().toLowerCase() !== OWNER_EMAIL) {
      setMessage("Этот кабинет закрыт для других адресов. Используй " + OWNER_EMAIL + ".");
      return;
    }
    setBusy(true); setMessage("");
    const result = authMode === "signup"
      ? await supabase.auth.signUp({
          email: OWNER_EMAIL,
          password,
          options: { emailRedirectTo: window.location.origin }
        })
      : await supabase.auth.signInWithPassword({ email: OWNER_EMAIL, password });
    setBusy(false);
    if (result.error) setMessage(result.error.message);
    else if (authMode === "signup" && !result.data.session) setMessage("Аккаунт создан. Подтверди адрес по ссылке из письма — она вернёт тебя на опубликованный сайт.");
    else if (result.data.user?.email?.toLowerCase() !== OWNER_EMAIL) {
      await supabase.auth.signOut();
      setMessage("Вход разрешён только для " + OWNER_EMAIL + ".");
    }
  }

  async function saveSettings() {
    if (!session?.user) return;
    setBusy(true); setMessage("");
    const { error } = await supabase.from("finance_settings").upsert({ user_id: session.user.id, ...settings, updated_at: new Date().toISOString() });
    setBusy(false);
    setMessage(error ? "Ошибка сохранения: " + error.message : "Настройки сохранены в облаке.");
  }

  async function addTransaction() {
    if (!session?.user || Number(amount) <= 0) return;
    setBusy(true); setMessage("");
    const { data, error } = await supabase.from("transactions").insert({
      user_id: session.user.id, type: txType, category, amount: Number(amount), comment
    }).select().single();
    setBusy(false);
    if (error) setMessage("Не удалось добавить операцию: " + error.message);
    else { setTransactions(prev => [data as Tx, ...prev]); setAmount(""); setComment(""); setMessage("Операция сохранена."); }
  }

  async function removeTransaction(id: string) {
    const { error } = await supabase.from("transactions").delete().eq("id", id);
    if (error) setMessage(error.message);
    else setTransactions(prev => prev.filter(x => x.id !== id));
  }

  if (loading) return <main className="shell"><p className="muted">Загружаю финансовый кабинет…</p></main>;

  if (!session) return (
    <main className="shell">
      <div className="card auth">
        <div className="brand">MY <span>FINANCE</span></div>
        <div className="intro" style={{marginTop:24}}>
          <h1>Твои деньги.<br/>Под твоим контролем.</h1>
          <p className="muted">Личный финансовый кабинет с облачным хранением.</p>
        </div>
        <label className="field">Электронная почта<input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="kairzhar@gmail.com"/></label>
        <label className="field">Пароль<input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Минимум 6 символов"/></label>
        <button className="primary full" disabled={busy || !email || password.length < 6} onClick={authenticate}>{busy ? "Подожди…" : authMode === "login" ? "Войти" : "Создать аккаунт"}</button>
        <button className="secondary full" onClick={()=>{setAuthMode(authMode==="login"?"signup":"login");setMessage("");}}>{authMode==="login"?"У меня ещё нет аккаунта":"У меня уже есть аккаунт"}</button>
        {message && <p className="error">{message}</p>}
        <p className="small" style={{marginTop:18}}>Данные доступны только после входа в твой аккаунт.</p>
      </div>
    </main>
  );

  return (
    <main className="shell">
      <header className="top">
        <div className="brand">MY <span>FINANCE</span></div>
        <button className="logout" onClick={()=>supabase.auth.signOut()}>Выйти</button>
      </header>
      <section className="intro">
        <p className="muted" style={{margin:"0 0 8px"}}>Личный финансовый план</p>
        <h1>Деньги под контролем</h1>
        <p className="muted" style={{margin:"8px 0 0"}}>Цель — накопить на BYD Yuan Up к августу 2027</p>
      </section>

      <section className="grid">
        <div className="card"><div className="metric-label">Текущий баланс</div><div className="metric green">{money(currentBalance)}</div><div className="small">Стартовый остаток + операции</div></div>
        <div className="card"><div className="metric-label">Цель накоплений</div><div className="metric">{money(Number(settings.savings_goal))}</div><div className="small">Плановая сумма покупки</div></div>
        <div className="card"><div className="metric-label">Осталось накопить</div><div className="metric blue">{money(Math.max(0,Number(settings.savings_goal)-currentBalance))}</div><div className="small">До достижения цели</div></div>
      </section>

      <section className="card section">
        <div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center"}}><h2 style={{margin:0}}>Прогресс к цели</h2><b className="green">{progress.toFixed(1)}%</b></div>
        <div className="progress"><div style={{width:progress+"%"}}/></div>
        <div className="small">{money(currentBalance)} из {money(Number(settings.savings_goal))}</div>
      </section>

      <section className="two section">
        <div className="card">
          <h2>План на месяц</h2>
          <div className="rowline"><span className="muted">Зарплата</span><b>{money(Number(settings.salary))}</b></div>
          <div className="rowline"><span className="muted">Доход от аренды</span><b>{money(Number(settings.rent_income))}</b></div>
          <div className="rowline"><span className="muted">Кредиты и ипотека</span><b>{money(Number(settings.fixed_payments))}</b></div>
          <div className="rowline"><span className="muted">Расходы на жизнь</span><b>{money(Number(settings.living_expenses))}</b></div>
          <div className="rowline"><span>Свободно до накоплений</span><b className="green">{money(monthlyFree)}</b></div>
          <div className="rowline"><span>Цель накопления в месяц</span><b>{money(Number(settings.monthly_savings_target))}</b></div>
        </div>
        <div className="card">
          <h2>Операции</h2>
          <div className="rowline"><span className="muted">Доходы</span><b className="green">+{money(totals.income)}</b></div>
          <div className="rowline"><span className="muted">Расходы</span><b className="red">−{money(totals.expense)}</b></div>
          <div className="rowline"><span className="muted">Количество записей</span><b>{transactions.length}</b></div>
          <p className="small">Показаны последние 30 операций.</p>
        </div>
      </section>

      <section className="two section">
        <div className="card">
          <h2>Добавить операцию</h2>
          <div className="formgrid">
            <label className="field">Тип<select value={txType} onChange={e=>setTxType(e.target.value as "income"|"expense")}><option value="expense">Расход</option><option value="income">Доход</option></select></label>
            <label className="field">Категория<select value={category} onChange={e=>setCategory(e.target.value)}>{["Продукты","Транспорт","Дом","Здоровье","Развлечения","Кредит","Зарплата","Аренда","Бонус","Прочее"].map(x=><option key={x}>{x}</option>)}</select></label>
            <label className="field">Сумма, ₸<input inputMode="numeric" type="number" min="1" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="Например, 15000"/></label>
            <label className="field">Комментарий<input value={comment} onChange={e=>setComment(e.target.value)} placeholder="Необязательно"/></label>
          </div>
          <button className="primary full" disabled={busy || Number(amount)<=0} onClick={addTransaction}>Сохранить операцию</button>
        </div>
        <div className="card">
          <h2>Последние операции</h2>
          {transactions.length===0 ? <p className="empty">Пока нет операций. Добавь первую запись.</p> : transactions.slice(0,8).map(tx=><div className="transaction" key={tx.id}><div><b>{tx.category}</b><div className="small">{tx.transaction_date}{tx.comment?" · "+tx.comment:""}</div></div><div style={{textAlign:"right"}}><b className={tx.type==="income"?"green":"red"}>{tx.type==="income"?"+":"−"}{money(Number(tx.amount))}</b><div><button className="small" style={{background:"none",border:0,color:"var(--muted)",padding:"4px 0"}} onClick={()=>removeTransaction(tx.id)}>Удалить</button></div></div></div>)}
        </div>
      </section>

      <section className="card section">
        <h2>Настройки финансового плана</h2>
        <div className="formgrid">
          {([
            ["starting_balance","Стартовые накопления"],
            ["savings_goal","Цель накоплений"],
            ["salary","Зарплата в месяц"],
            ["rent_income","Доход от аренды"],
            ["monthly_savings_target","План накоплений в месяц"],
            ["fixed_payments","Кредиты и ипотека"],
            ["living_expenses","Расходы на жизнь"]
          ] as const).map(([key,label])=><label className="field" key={key}>{label}, ₸<input type="number" value={settings[key]} onChange={e=>setSettings(prev=>({...prev,[key]:Number(e.target.value)}))}/></label>)}
          <label className="field">Дата цели<input type="date" value={settings.target_date} onChange={e=>setSettings(prev=>({...prev,target_date:e.target.value}))}/></label>
        </div>
        <button className="primary full" disabled={busy} onClick={saveSettings}>{busy?"Сохраняю…":"Сохранить настройки"}</button>
        {message && <p className={message.startsWith("Ошибка")||message.startsWith("Не удалось")?"error":"small"}>{message}</p>}
      </section>
      <p className="small" style={{textAlign:"center",marginTop:22}}>Данные сохраняются в Supabase и привязаны к твоему аккаунту.</p>
    </main>
  );
}