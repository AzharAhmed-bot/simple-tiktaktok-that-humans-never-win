// ai.worker.ts
// This file runs in a separate Web Worker thread.

type Player = "X" | "O";
type Cell = Player | null;
type BoardState = Cell[][];
type Action = [number, number];

// Simplified log types for the summary
interface SummaryLog {
  type: "summary";
  moveScores: { action: Action; score: number }[];
  maxDepth: number;
}

const X: Player = "X";
const O: Player = "O";
const EMPTY: Cell = null;

let maxDepthReached = 0;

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

function availableActions(board: BoardState): Action[] {
  const actions: Action[] = [];
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      if (board[i][j] === EMPTY) actions.push([i, j]);
    }
  }
  return actions;
}

function result(board: BoardState, action: Action): BoardState {
  const [i, j] = action;
  if (board[i][j] !== EMPTY) throw new Error("Invalid action");
  const cp = nextPlayer(board);
  const copy: BoardState = board.map((r) => r.slice());
  copy[i][j] = cp;
  return copy;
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
  return availableActions(board).length === 0;
}

function utility(board: BoardState): number {
  const w = winner(board);
  if (w === X) return 1;
  if (w === O) return -1;
  return 0;
}

// Minimax with depth tracking
function minimax(board: BoardState): Action | null {
  if (terminal(board)) return null;
  const current = nextPlayer(board);
  maxDepthReached = 0;
  const moveScores: { action: Action; score: number }[] = [];

  let bestAction: Action | null = null;
  let bestVal: number;

  if (current === X) {
    bestVal = -Infinity;
    for (const action of availableActions(board)) {
      const val = minValue(result(board, action), 0);
      moveScores.push({ action, score: val });
      if (val > bestVal) {
        bestVal = val;
        bestAction = action;
      }
    }
  } else {
    bestVal = Infinity;
    for (const action of availableActions(board)) {
      const val = maxValue(result(board, action), 0);
      moveScores.push({ action, score: val });
      if (val < bestVal) {
        bestVal = val;
        bestAction = action;
      }
    }
  }

  // Send summary log and final move to the main thread
  self.postMessage({ type: "summary", payload: [{ type: "summary", moveScores, maxDepth: maxDepthReached }] });
  self.postMessage({ type: "move_complete", payload: { action: bestAction } });
  
  return bestAction;
}

function maxValue(board: BoardState, depth: number): number {
  maxDepthReached = Math.max(maxDepthReached, depth);
  if (terminal(board)) {
    return utility(board);
  }
  let v = -Infinity;
  for (const action of availableActions(board)) {
    v = Math.max(v, minValue(result(board, action), depth + 1));
  }
  return v;
}

function minValue(board: BoardState, depth: number): number {
  maxDepthReached = Math.max(maxDepthReached, depth);
  if (terminal(board)) {
    return utility(board);
  }
  let v = Infinity;
  for (const action of availableActions(board)) {
    v = Math.min(v, maxValue(result(board, action), depth + 1));
  }
  return v;
}

// Listen for messages from the main thread
self.onmessage = (event) => {
  const { board } = event.data;
  minimax(board);
};