import React, { useEffect, useMemo, useState, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Brain, RefreshCcw, User, Bot, Sword } from "lucide-react";

// --- Game constants & Types ---
type Player = "X" | "O";
type Cell = Player | null;
export type BoardState = Cell[][];
type Action = [number, number];
type Phase = "intro" | "pick" | "play" | "over";

// New simplified log types
interface SummaryLog {
  type: "summary";
  moveScores: { action: Action; score: number }[];
  maxDepth: number;
}

interface HeaderLog {
  type: "header";
  text: string;
}

type ThinkingLogEntry = SummaryLog | HeaderLog;

const X: Player = "X";
const O: Player = "O";
const EMPTY: Cell = null;

function initialState(): BoardState {
  return [
    [EMPTY, EMPTY, EMPTY],
    [EMPTY, EMPTY, EMPTY],
    [EMPTY, EMPTY, EMPTY],
  ];
}

function nextPlayer(board: BoardState): Player {
  let xCount = 0;
  let oCount = 0;
  for (const row of board) {
    for (const c of row) {
      if (c === X) xCount++;
      if (c === O) oCount++;
    }
  }
  return oCount < xCount ? O : X;
}

function winner(board: BoardState): Player | null {
  const lines: Action[][] = [
    [[0, 0], [0, 1], [0, 2]],
    [[1, 0], [1, 1], [1, 2]],
    [[2, 0], [2, 1], [2, 2]],
    [[0, 0], [1, 0], [2, 0]],
    [[0, 1], [1, 1], [2, 1]],
    [[0, 2], [1, 2], [2, 2]],
    [[0, 0], [1, 1], [2, 2]],
    [[0, 2], [1, 1], [2, 0]],
  ];
  for (const line of lines) {
    const [a, b, c] = line;
    const v1 = board[a[0]][a[1]];
    const v2 = board[b[0]][b[1]];
    const v3 = board[c[0]][c[1]];
    if (v1 && v1 === v2 && v2 === v3) return v1;
  }
  return null;
}

function terminal(board: BoardState): boolean {
  if (winner(board)) return true;
  const available = board.flat().filter(cell => cell === EMPTY);
  return available.length === 0;
}

// --- UI Helpers ---
interface SquareProps {
  value: Cell;
  onClick: () => void;
  disabled: boolean;
}

function Square({ value, onClick, disabled }: SquareProps) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="w-20 h-20 lg:w-24 lg:h-24 xl:w-28 xl:h-28 text-3xl lg:text-4xl font-bold grid place-items-center rounded-2xl border border-zinc-300 bg-white hover:bg-zinc-50 disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
    >
      {value}
    </button>
  );
}

interface BoardProps {
  board: BoardState;
  onMove: (i: number, j: number) => void;
  locked: boolean;
}

function Board({ board, onMove, locked }: BoardProps) {
  return (
    <div className="grid grid-cols-3 gap-3 p-3 bg-zinc-100 rounded-3xl shadow-inner">
      {board.map((row, i) =>
        row.map((cell, j) => (
          <Square
            key={`${i}-${j}`}
            value={cell}
            onClick={() => onMove(i, j)}
            disabled={locked || cell !== EMPTY}
          />
        ))
      )}
    </div>
  );
}

const Badge: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-zinc-900 text-white text-xs uppercase tracking-wide shadow">
    {children}
  </span>
);

// --- Main Component ---
export default function UnbeatableTicTacToe() {
  const [phase, setPhase] = useState<Phase>("intro");
  const [playerMark, setPlayerMark] = useState<Player | null>(null);
  const [board, setBoard] = useState<BoardState>(initialState());
  const [thinking, setThinking] = useState<boolean>(false);
  const [thinkingFeed, setThinkingFeed] = useState<(ThinkingLogEntry & { id?: string })[]>([]);
  const [winnerMark, setWinnerMark] = useState<Player | null>(null);

  const worker = useRef<Worker | null>(null);

  const current = useMemo(() => nextPlayer(board), [board]);
  const humanTurn = playerMark && current === playerMark;
  const aiMark = playerMark ? (playerMark === X ? O : X) : null;

  useEffect(() => {
    worker.current = new Worker(new URL("./ai.worker.ts", import.meta.url));

    worker.current.onmessage = (event) => {
      const { type, payload } = event.data;

      switch (type) {
        case "summary":
          setThinkingFeed(prev => [
            ...payload.map((e: ThinkingLogEntry) => ({ ...e, id: `${Date.now()}-${Math.random()}` })),
            ...prev
          ]);
          break;
        case "move_complete":
          { const { action } = payload;
          if (action && aiMark) {
            setBoard(prevBoard => {
              const [i, j] = action;
              const newBoard = prevBoard.map(r => r.slice()) as BoardState;
              newBoard[i][j] = aiMark;
              return newBoard;
            });
          }
          setThinking(false);
          break; }
      }
    };

    return () => {
      if (worker.current) {
        worker.current.terminate();
      }
    };
  }, [aiMark]);

  useEffect(() => {
    if (phase === "play" && aiMark && nextPlayer(board) === aiMark && !thinking) {
      setThinking(true);
      setThinkingFeed([{ type: "header", text: `AI (${aiMark}) is evaluating...` }]);
      worker.current?.postMessage({ board, player: aiMark });
    }
  }, [board, phase, aiMark, thinking]);

  useEffect(() => {
    if (terminal(board)) {
      setPhase("over");
      setWinnerMark(winner(board));
    }
  }, [board]);

  function resetAll() {
    setPhase("intro");
    setPlayerMark(null);
    setBoard(initialState());
    setThinking(false);
    setThinkingFeed([]);
    setWinnerMark(null);
  }

  function pick(mark: Player) {
    setPlayerMark(mark);
    setBoard(initialState());
    setPhase("play");
  }

  function humanMove(i: number, j: number) {
    if (!humanTurn || board[i][j] !== EMPTY || thinking) return;
    const newBoard = board.map((r) => r.slice()) as BoardState;
    newBoard[i][j] = playerMark;
    setBoard(newBoard);
  }

  const statusText = useMemo(() => {
    if (phase === "intro") return "Welcome";
    if (phase === "pick") return "Choose your side";
    if (phase === "play") {
      if (thinking) return "AI is thinking...";
      return humanTurn ? "Your turn" : "AI's turn";
    }
    if (phase === "over") {
      const w = winnerMark;
      if (!w) return "Draw!";
      return w === playerMark ? "You win? How?!" : "AI wins";
    }
    return "";
  }, [phase, thinking, humanTurn, playerMark, winnerMark]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-zinc-50 to-zinc-100 text-zinc-900 p-4 lg:p-8">
      <div className="mx-auto max-w-6xl">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <Sword className="w-6 h-6" />
            <h1 className="text-2xl lg:text-3xl font-extrabold tracking-tight">
              Unbeatable Tic‑Tac‑Toe
            </h1>
          </div>
          <div className="flex items-center gap-3">
            <Badge>
              <Brain className="w-4 h-4" />
              Minimax AI
            </Badge>
            <button
              onClick={resetAll}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-2xl bg-white border border-zinc-300 shadow-sm hover:bg-zinc-50"
              title="Reset"
            >
              <RefreshCcw className="w-4 h-4" /> Reset
            </button>
          </div>
        </div>
        <div className="grid lg:grid-cols-2 gap-6 items-start">
          <div>
            <div className="mb-3 flex items-center gap-2">
              <Badge>{statusText}</Badge>
              {phase === "play" && (
                <span className="text-sm text-zinc-600">
                  {humanTurn ? (
                    <span className="inline-flex items-center gap-2"><User className="w-4 h-4" /> You are <b className="mx-1">{playerMark}</b></span>
                  ) : (
                    <span className="inline-flex items-center gap-2"><Bot className="w-4 h-4" /> AI is <b className="mx-1">{aiMark}</b></span>
                  )}
                </span>
              )}
            </div>
            <div className="relative">
              <AnimatePresence mode="wait">
                {phase === "intro" && (
                  <motion.div
                    key="intro"
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -16 }}
                    className="bg-white rounded-3xl p-8 shadow"
                  >
                    <h2 className="text-3xl font-extrabold mb-3">
                      The Tic‑Tac‑Toe you’ll never beat.
                    </h2>
                    <p className="text-zinc-600 mb-6">
                      Challenge an optimal Minimax opponent. Outsmart it if you can.
                    </p>
                    <div className="flex gap-3">
                      <button
                        onClick={() => setPhase("pick")}
                        className="px-5 py-3 rounded-2xl bg-zinc-900 text-white shadow hover:bg-black"
                      >
                        Accept the challenge
                      </button>
                      <button
                        onClick={resetAll}
                        className="px-5 py-3 rounded-2xl bg-white border border-zinc-300 shadow hover:bg-zinc-50"
                      >
                        Not today
                      </button>
                    </div>
                  </motion.div>
                )}
                {phase === "pick" && (
                  <motion.div
                    key="pick"
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -16 }}
                    className="bg-white rounded-3xl p-8 shadow"
                  >
                    <h3 className="text-2xl font-bold mb-4">Pick your side</h3>
                    <div className="flex gap-4">
                      <button
                        onClick={() => pick(X)}
                        className="flex-1 px-6 py-4 rounded-3xl bg-zinc-900 text-white text-2xl font-extrabold shadow hover:bg-black"
                      >
                        I’ll be X
                      </button>
                      <button
                        onClick={() => pick(O)}
                        className="flex-1 px-6 py-4 rounded-3xl bg-white border border-zinc-300 text-2xl font-extrabold shadow hover:bg-zinc-50"
                      >
                        I’ll be O
                      </button>
                    </div>
                    <p className="text-sm text-zinc-500 mt-4">
                      If you pick O, the AI goes first as X.
                    </p>
                  </motion.div>
                )}
                {phase === "play" && (
                  <motion.div
                    key="play"
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -16 }}
                    className="bg-white rounded-3xl p-5 shadow"
                  >
                    <Board board={board} onMove={humanMove} locked={!humanTurn || thinking} />
                  </motion.div>
                )}
                {phase === "over" && (
                  <motion.div
                    key="over"
                    initial={{ opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -16 }}
                    className="bg-white rounded-3xl p-8 shadow"
                  >
                    <h3 className="text-2xl font-bold mb-2">Game Over</h3>
                    <p className="mb-4 text-zinc-700">
                      {winnerMark
                        ? winnerMark === playerMark
                          ? "You broke the odds!"
                          : "The AI prevailed."
                        : "It’s a draw — as expected vs. optimal play."}
                    </p>
                    <div className="flex gap-3">
                      <button
                        onClick={() => {
                          setBoard(initialState());
                          setPhase("play");
                          setThinkingFeed([]);
                          setWinnerMark(null);
                        }}
                        className="px-5 py-3 rounded-2xl bg-zinc-900 text-white shadow hover:bg-black"
                      >
                        Play again
                      </button>
                      <button
                        onClick={resetAll}
                        className="px-5 py-3 rounded-2xl bg-white border border-zinc-300 shadow hover:bg-zinc-50"
                      >
                        New challenge
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
          <div className="lg:sticky lg:top-8">
            <div className="bg-white rounded-3xl shadow p-5 h-[28rem] lg:h-[34rem] overflow-hidden flex flex-col">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <Brain className="w-5 h-5" />
                  <h3 className="font-semibold">AI Thinking Visualizer</h3>
                </div>
                <span className={`text-xs px-2 py-1 rounded-full ${thinking ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"}`}>
                  {thinking ? "Evaluating" : "Idle"}
                </span>
              </div>
              <div className="text-sm text-zinc-600 mb-3">
                Watch the Minimax search consider moves and scores. Higher is better for X, lower is better for O.
              </div>
              <div className="relative flex-1">
                <div className="absolute inset-0 overflow-auto space-y-1 pr-2">
                  {thinkingFeed.length === 0 && (
                    <div className="text-zinc-400 text-sm">No thoughts yet. Make a move…</div>
                  )}
                  {thinkingFeed.map((e, idx) => (
                    <div key={e.id ?? idx} className="text-xs">
                      {e.type === "header" && (
                        <div className="px-2 py-1 rounded-lg bg-zinc-900 text-white inline-block shadow">{e.text}</div>
                      )}
                      {e.type === "summary" && (
                        <>
                          <div className="mb-2">
                            <span className="px-2 py-1 rounded-lg bg-zinc-100 border border-zinc-200 inline-block">
                              <span className="opacity-70">Simulation Depth:</span> {e.maxDepth} moves
                            </span>
                          </div>
                          {e.moveScores.map((scoreInfo, sIdx) => (
                            <div key={sIdx} className="px-2 py-1 rounded-lg bg-zinc-50 border border-zinc-200 inline-block mb-1">
                              <code>
                                Evaluating move ({scoreInfo.action[0]},{scoreInfo.action[1]}) → Score: {scoreInfo.score}
                              </code>
                            </div>
                          ))}
                        </>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="mt-8 text-center text-sm text-zinc-500">
          Optimal play guarantees at least a draw for the AI. Can you force a win?
        </div>
      </div>
    </div>
  );
}