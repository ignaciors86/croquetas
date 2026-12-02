'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useCuloGame } from './useCuloGame';
import Hand from './Hand';
import CardFace, { CardBack } from './CardFace';
import SharePanel from './SharePanel';
import { ROLE_LABELS, rankOf, validatePlay, SEAT_COUNT } from '@/lib/culo/engine';
import { useCroquetaTransition, HOME_BACKGROUND } from '@/components/Croquetas26/TransitionLayer';
import config from '@/lib/croquetas26/sections.json';

const section = config.sections.find(s => s.slug === 'el-culo');

function JoinForm({ onJoin, full }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  return (
    <form
      className="culo-join"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try { await onJoin(name.trim() || 'Invitada'); } catch (err) { setError(err.message); setBusy(false); }
      }}
    >
      <p className="culo-join__title">Te han invitado a una partida de El Culo</p>
      {full ? (
        <p className="culo-join__error">La mesa está llena (no quedan bots que sustituir).</p>
      ) : (
        <>
          <label className="culo-field">
            <span>Tu nombre</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={24} autoFocus placeholder="¿Cómo te llamas?" />
          </label>
          <button className="culo-btn culo-btn--primary" disabled={busy}>{busy ? 'Entrando…' : 'Sentarme'}</button>
          {error && <p className="culo-join__error">{error}</p>}
        </>
      )}
    </form>
  );
}

function Opponent({ seat, index, view, position }) {
  const isTurn = view.turn === index;
  const passed = view.passes.includes(index);
  const finishedPos = view.finishOrder.indexOf(index);
  const backs = Math.min(seat.count, 12);
  return (
    <div className={`culo-opp culo-opp--${position} ${isTurn ? 'is-turn' : ''}`}>
      <div className="culo-opp__fan" aria-hidden="true">
        {Array.from({ length: backs }, (_, i) => (
          <CardBack key={i} className="culo-opp__back" style={{ '--k': i - (backs - 1) / 2 }} />
        ))}
      </div>
      <div className="culo-opp__info">
        <span className="culo-opp__name">{seat.name}{seat.kind === 'bot' ? ' 🤖' : ''}</span>
        <span className="culo-opp__meta">
          {seat.count} cartas
          {seat.role && <b className={`culo-role culo-role--${seat.role}`}>{ROLE_LABELS[seat.role]}</b>}
          {passed && <i>pasa</i>}
          {finishedPos >= 0 && view.phase === 'playing' && <i>¡fuera!</i>}
        </span>
      </div>
    </div>
  );
}

export default function CuloTable({ gameId }) {
  const { identity, view, cards, error, notFound, act, join } = useCuloGame(gameId);
  const [selected, setSelected] = useState([]);
  const [focus, setFocus] = useState(null);
  const [showShare, setShowShare] = useState(false);
  const dropRef = useRef(null);
  const transition = useCroquetaTransition();

  const you = view && view.you >= 0 ? view.you : -1;
  const me = you >= 0 ? view.seats[you] : null;
  const hand = me?.hand || [];
  const myExchange = view?.phase === 'exchange' ? view.exchange.find(e => e.from === you && !e.done) : null;
  const myTurn = view?.phase === 'playing' && view.turn === you;

  // Limpiar selección de cartas que ya no están en la mano
  useEffect(() => {
    setSelected(sel => sel.filter(id => hand.includes(id)));
  }, [hand.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  // Al empezar en el lobby, abrir el panel de invitar
  useEffect(() => {
    if (view?.phase === 'lobby' && you === view.host) setShowShare(true);
  }, [view?.phase, you, view?.host]);

  const toggle = (id) => {
    setFocus(id);
    setSelected((sel) => {
      if (sel.includes(id)) return sel.filter(x => x !== id);
      if (myExchange) return sel.length >= myExchange.count ? [...sel.slice(1), id] : [...sel, id];
      // Para jugar: solo cartas del mismo número
      const same = sel.filter(x => rankOf(x) === rankOf(id));
      return [...same, id].slice(-4);
    });
  };

  const playError = useMemo(() => {
    if (!view || !myTurn || selected.length === 0) return null;
    // validatePlay necesita el estado completo; basta con la vista para esto
    return validatePlay({ ...view, seats: view.seats.map((s, i) => ({ hand: i === you ? hand : [] })) }, you, selected);
  }, [view, myTurn, selected, hand, you]);

  const play = async (ids = selected) => {
    if (myExchange) {
      if (ids.length === myExchange.count && await act({ type: 'give', cards: ids })) setSelected([]);
      return;
    }
    if (!myTurn) return;
    if (await act({ type: 'play', cards: ids })) setSelected([]);
  };

  const goHome = (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    transition.exit({ key: 'culo-exit', seed: section.seed, accent: section.accent, background: HOME_BACKGROUND }, '/');
  };

  if (notFound) {
    return (
      <main className="culo-page culo-page--center">
        <p className="culo-join__title">Esta partida no existe (o se ha borrado).</p>
        <Link className="culo-btn culo-btn--primary" href="/el-culo">Montar otra</Link>
      </main>
    );
  }

  if (!view) {
    return <main className="culo-page culo-page--center"><p className="culo-muted">Barajando…</p></main>;
  }

  if (you < 0) {
    const full = !view.seats.some(s => s.kind === 'bot');
    return (
      <main className="culo-page culo-page--center">
        <JoinForm onJoin={join} full={full} />
      </main>
    );
  }

  // Rivales relativos a ti: izquierda, enfrente, derecha
  const positions = ['left', 'top', 'right'];
  const opponents = [1, 2, 3].map(k => (you + k) % SEAT_COUNT);
  const lastPlay = view.lastPlay;
  const turnName = view.turn !== null ? view.seats[view.turn]?.name : null;
  const focusId = focus && hand.includes(focus) ? focus : selected[selected.length - 1];

  let status = '';
  if (view.phase === 'lobby') status = you === view.host ? 'Invita a quien quieras y empieza. Los huecos los ocupan bots.' : 'Esperando a que el anfitrión empiece…';
  else if (view.phase === 'exchange') status = myExchange ? `Elige ${myExchange.count} carta(s) para dar a ${view.seats[myExchange.to].name}` : 'Intercambio de cartas…';
  else if (view.phase === 'playing') status = myTurn ? (lastPlay ? `Tu turno: supera con ${lastPlay.count} carta(s) o pasa` : 'Sales tú: echa lo que quieras') : `Turno de ${turnName}`;
  else if (view.phase === 'roundEnd') status = 'Fin de la mano';

  return (
    <main className="culo-page" style={{ '--accent': section.accent }}>
      <div className="c26-backdrop" aria-hidden="true" />

      <header className="culo-top">
        <Link href="/" className="c26-pill" onClick={goHome}><span aria-hidden="true">←</span> Croquetas 26</Link>
        <div className="culo-top__title">
          <span>El Culo</span>
          <small>Mano {Math.max(1, view.round)} · {me.role ? ROLE_LABELS[me.role] : 'sin cargo'}</small>
        </div>
        <button type="button" className="c26-pill" onClick={() => setShowShare(s => !s)}><span className="culo-hide-sm">Invitar · </span>QR</button>
      </header>

      {opponents.map((idx, k) => (
        <Opponent key={idx} seat={view.seats[idx]} index={idx} view={view} position={positions[k]} />
      ))}

      <section ref={dropRef} className={`culo-table ${myTurn ? 'is-droppable' : ''}`} aria-label="Mesa">
        {lastPlay ? (
          <div className={`culo-pile ${lastPlay.salto ? 'is-salto' : ''}`} key={lastPlay.at}>
            {lastPlay.cards.map((id, i) => (
              <div key={id} className="culo-pile__card" style={{ '--k': i - (lastPlay.cards.length - 1) / 2 }}>
                <CardFace id={id} card={cards[id]} />
              </div>
            ))}
            <span className="culo-pile__who">{view.seats[lastPlay.seat].name}{lastPlay.salto ? ' · ¡SALTO!' : ''}</span>
          </div>
        ) : (
          <p className="culo-table__empty">{view.phase === 'playing' ? 'Mesa limpia' : ' '}</p>
        )}
        {myTurn && <p className="culo-table__drop">Arrastra aquí tus cartas</p>}
      </section>

      <div className="culo-status" role="status" aria-live="polite">
        <span className={myTurn || myExchange ? 'is-you' : ''}>{status}</span>
        {error && <span className="culo-status__error">{error}</span>}
      </div>

      {focusId && cards[focusId] && (
        <aside className="culo-preview" aria-live="polite">
          <CardFace id={focusId} card={cards[focusId]} />
        </aside>
      )}

      <div className="culo-controls">
        {view.phase === 'lobby' && you === view.host && (
          <button className="culo-btn culo-btn--primary" onClick={() => act({ type: 'start' })}>Repartir</button>
        )}
        {view.phase === 'playing' && (
          <>
            <button className="culo-btn" disabled={!myTurn || !lastPlay} onClick={() => act({ type: 'pass' })}>Paso</button>
            <button className="culo-btn culo-btn--primary" disabled={!myTurn || !selected.length || !!playError} onClick={() => play()} title={playError || ''}>
              Echar {selected.length > 1 ? `(${selected.length})` : ''}
            </button>
          </>
        )}
        {myExchange && (
          <button className="culo-btn culo-btn--primary" disabled={selected.length !== myExchange.count} onClick={() => play()}>
            Dar {selected.length}/{myExchange.count}
          </button>
        )}
      </div>

      <Hand
        hand={hand}
        cards={cards}
        selected={selected}
        onToggle={toggle}
        onFocusCard={setFocus}
        dropZoneRef={dropRef}
        disabled={!myTurn && !myExchange}
        onDropOnTable={(ids) => play(ids)}
      />

      {view.phase === 'roundEnd' && (
        <div className="culo-overlay">
          <div className="culo-ranking">
            <p className="culo-ranking__title">Fin de la mano {view.round}</p>
            <ol>
              {view.finishOrder.map((idx) => (
                <li key={idx} className={`culo-role--${view.seats[idx].role}`}>
                  <b>{ROLE_LABELS[view.seats[idx].role]}</b> {view.seats[idx].name}{idx === you ? ' (tú)' : ''}
                </li>
              ))}
            </ol>
            <button className="culo-btn culo-btn--primary" onClick={() => act({ type: 'start' })}>Siguiente mano</button>
          </div>
        </div>
      )}

      {showShare && (
        <div className="culo-overlay" onClick={(e) => { if (e.target === e.currentTarget) setShowShare(false); }}>
          <SharePanel gameId={gameId} onClose={() => setShowShare(false)} />
        </div>
      )}

      <ol className="culo-log" aria-label="Historial">
        {view.log.slice(-4).map((l) => <li key={l.t + l.text}>{l.text}</li>)}
      </ol>
    </main>
  );
}
