# AutoPulse Parts Marketplace — Frontend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Parts catalog section to the real AutoPulse frontend (`me-github/autopulse`, NOT `react-practice`) — a public `/hisseler` catalog page with model tabs + seller checkbox filter + card grid, and an authenticated `/magazam/hisseler-yukle` admin/shop upload page that talks to the backend built in the companion backend plan.

**Architecture:** Follows the existing app's established conventions exactly: CSS Modules per component, a plain-fetch `src/api/parts.ts` module (matching `src/api/shop.ts`'s style — `credentials: 'include'`, typed errors, `FormData` for uploads), React Router routes added to `src/App.tsx`, and the existing `--accent`/`--bg-*` CSS custom properties from `src/styles/globals.css` (NOT the cyan palette from the original spec draft — the real app already uses an orange accent, and new components must match the live app, not a stale color memo).

**Tech Stack:** React 19, TypeScript, Vite, react-router-dom v7, CSS Modules, native `fetch`.

## Global Constraints

- Repo root: `/Users/frontend/workspace/me-github/autopulse` (a real, already-built app — do not create files under `react-practice`; that repo only holds the spec/plan docs).
- API base URL: `import.meta.env.VITE_AVTOPULSE_API_BASE ?? ''` (see `src/api/shop.ts:1`) — every new API function in `src/api/parts.ts` must use this same constant, not a hardcoded host.
- All authenticated requests use `credentials: 'include'` (cookie-based session, no bearer tokens) — see `src/api/shop.ts`'s `shopLogin`/`createShopProduct`/`uploadProductImages`.
- CSS variables to use (from `src/styles/globals.css`, already live — do not invent new ones): `--bg-primary`, `--bg-secondary`, `--bg-elevated`, `--border`, `--border-strong`, `--accent`, `--accent-strong`, `--accent-soft`, `--text-primary`, `--text-secondary`, `--text-tertiary`, `--radius`, `--radius-lg`, `--shadow-md`, `--space-*`, `--font-sans`.
- Every new page/component gets its own `ComponentName.module.css` file, following `ListingCard.tsx` + `ListingCard.module.css` as the pattern.
- 401 responses from an authenticated endpoint must throw a dedicated typed error class (see `ShopUnauthorizedError` pattern in `src/api/shop.ts`), not a generic `Error`.
- Routes are registered in `src/App.tsx`'s `<Routes>` block, inside the existing `<Router>`/`<AuthProvider>`/`<CompareProvider>`/`<ThemeProvider>` nesting — do not restructure that nesting.

---

### Task 1: `src/api/parts.ts` — typed API client

**Files:**
- Create: `src/api/parts.ts`
- Test: `src/api/parts.test.ts`

**Interfaces:**
- Consumes: backend endpoints from the companion backend plan — `GET /api/parts/sellers`, `GET /api/parts?model=&sellerIds=&page=&limit=`, `POST /api/parts/upload` (multipart, field `file` + `sellerName`), `GET /api/parts/upload/{jobId}/status`.
- Produces:
  ```ts
  export interface Seller {
    id: number;
    name: string;
  }

  export interface Part {
    id: number;
    sellerId: number;
    sellerName: string;
    model: string;
    rowNo?: number;
    oem?: string;
    description?: string;
    yearRange?: string;
    priceRaw?: string;
    priceMadeInChina?: number;
    priceOriginalNew?: number;
    priceOriginalUsed?: number;
    imageUrl?: string;
  }

  export interface PartsFilter {
    model?: string;
    sellerIds?: number[];
    page?: number;
    limit?: number;
  }

  export interface PartsListResult {
    parts: Part[];
    total: number;
  }

  export type UploadJobStatus = 'pending' | 'processing' | 'done' | 'failed';

  export interface UploadJob {
    id: string;
    status: UploadJobStatus;
    processed: number;
    total: number;
    error?: string;
  }

  export class PartsUnauthorizedError extends Error {}

  export function getSellers(): Promise<Seller[]>
  export function getParts(filter: PartsFilter): Promise<PartsListResult>
  export function uploadPartsExcel(file: File, sellerName: string): Promise<{ jobId: string }>
  export function getUploadStatus(jobId: string): Promise<UploadJob>
  ```
  Consumed by Task 2 (SellerFilterPanel), Task 3 (PartCard/PartsGrid), Task 5 (Parts page), Task 6 (upload page).

- [ ] **Step 1: Write the failing test**

```ts
// src/api/parts.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  getSellers,
  getParts,
  uploadPartsExcel,
  getUploadStatus,
  PartsUnauthorizedError,
} from './parts';

describe('parts api client', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    global.fetch = vi.fn();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('getSellers calls GET /api/parts/sellers and returns parsed JSON', async () => {
    const mockSellers = [{ id: 1, name: 'Made in China Store' }];
    (global.fetch as any).mockResolvedValue({
      ok: true,
      json: async () => mockSellers,
    });

    const result = await getSellers();

    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/parts/sellers'),
      expect.objectContaining({ credentials: 'include' })
    );
    expect(result).toEqual(mockSellers);
  });

  it('getParts builds query params from filter and returns { parts, total }', async () => {
    const mockResult = { parts: [{ id: 1, sellerId: 1, sellerName: 'X', model: 'model3' }], total: 1 };
    (global.fetch as any).mockResolvedValue({
      ok: true,
      json: async () => mockResult,
    });

    const result = await getParts({ model: 'model3', sellerIds: [1, 2], page: 2, limit: 20 });

    const calledUrl = (global.fetch as any).mock.calls[0][0] as string;
    expect(calledUrl).toContain('/api/parts?');
    expect(calledUrl).toContain('model=model3');
    expect(calledUrl).toContain('sellerIds=1%2C2');
    expect(calledUrl).toContain('page=2');
    expect(calledUrl).toContain('limit=20');
    expect(result).toEqual(mockResult);
  });

  it('getParts omits empty filter fields from the query string', async () => {
    (global.fetch as any).mockResolvedValue({ ok: true, json: async () => ({ parts: [], total: 0 }) });

    await getParts({});

    const calledUrl = (global.fetch as any).mock.calls[0][0] as string;
    expect(calledUrl).not.toContain('model=');
    expect(calledUrl).not.toContain('sellerIds=');
  });

  it('uploadPartsExcel sends multipart FormData with file and sellerName', async () => {
    (global.fetch as any).mockResolvedValue({
      ok: true,
      json: async () => ({ jobId: 'job-123' }),
    });

    const file = new File(['dummy'], 'parts.xlsx');
    const result = await uploadPartsExcel(file, 'My Seller');

    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/parts/upload'),
      expect.objectContaining({ method: 'POST', credentials: 'include' })
    );
    const call = (global.fetch as any).mock.calls[0][1];
    expect(call.body).toBeInstanceOf(FormData);
    expect(result).toEqual({ jobId: 'job-123' });
  });

  it('uploadPartsExcel throws PartsUnauthorizedError on 401', async () => {
    (global.fetch as any).mockResolvedValue({ ok: false, status: 401 });

    const file = new File(['dummy'], 'parts.xlsx');
    await expect(uploadPartsExcel(file, 'Seller')).rejects.toBeInstanceOf(PartsUnauthorizedError);
  });

  it('getUploadStatus calls the status endpoint with the job id in the path', async () => {
    const mockJob = { id: 'job-123', status: 'processing', processed: 5, total: 100 };
    (global.fetch as any).mockResolvedValue({ ok: true, json: async () => mockJob });

    const result = await getUploadStatus('job-123');

    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/parts/upload/job-123/status'),
      expect.any(Object)
    );
    expect(result).toEqual(mockJob);
  });
});
```

- [ ] **Step 2: Check whether a test runner is already configured**

Run: `cd /Users/frontend/workspace/me-github/autopulse && cat package.json | grep -i vitest; ls vitest.config.* 2>/dev/null; find src -iname "*.test.ts*" | head -5`

If vitest is NOT present, this is the first test file in the project — add it:

```bash
cd /Users/frontend/workspace/me-github/autopulse
npm install -D vitest @vitest/coverage-v8 jsdom
```

Then add a `"test": "vitest run"` script to `package.json`'s `"scripts"` block, and create `vitest.config.ts`:

```ts
// vitest.config.ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    globals: false,
  },
});
```

If vitest IS already present (check the grep output above before assuming), skip this step's install/config and just confirm the existing config supports `jsdom` + `File`/`FormData` globals (both are standard in Node 20+/jsdom, no extra setup needed).

- [ ] **Step 3: Run test to verify it fails**

Run: `cd /Users/frontend/workspace/me-github/autopulse && npx vitest run src/api/parts.test.ts`

Expected: FAIL (module `./parts` not found).

- [ ] **Step 4: Write the implementation**

```ts
// src/api/parts.ts
const API_BASE = import.meta.env.VITE_AVTOPULSE_API_BASE ?? '';

export interface Seller {
  id: number;
  name: string;
}

export interface Part {
  id: number;
  sellerId: number;
  sellerName: string;
  model: string;
  rowNo?: number;
  oem?: string;
  description?: string;
  yearRange?: string;
  priceRaw?: string;
  priceMadeInChina?: number;
  priceOriginalNew?: number;
  priceOriginalUsed?: number;
  imageUrl?: string;
}

export interface PartsFilter {
  model?: string;
  sellerIds?: number[];
  page?: number;
  limit?: number;
}

export interface PartsListResult {
  parts: Part[];
  total: number;
}

export type UploadJobStatus = 'pending' | 'processing' | 'done' | 'failed';

export interface UploadJob {
  id: string;
  status: UploadJobStatus;
  processed: number;
  total: number;
  error?: string;
}

export class PartsUnauthorizedError extends Error {}

export async function getSellers(): Promise<Seller[]> {
  const res = await fetch(`${API_BASE}/api/parts/sellers`, {
    credentials: 'include',
  });
  if (!res.ok) {
    throw new Error(`getSellers failed: ${res.status}`);
  }
  return res.json();
}

export async function getParts(filter: PartsFilter): Promise<PartsListResult> {
  const params = new URLSearchParams();
  if (filter.model) params.set('model', filter.model);
  if (filter.sellerIds && filter.sellerIds.length > 0) {
    params.set('sellerIds', filter.sellerIds.join(','));
  }
  if (filter.page) params.set('page', String(filter.page));
  if (filter.limit) params.set('limit', String(filter.limit));

  const qs = params.toString();
  const res = await fetch(`${API_BASE}/api/parts${qs ? `?${qs}` : ''}`, {
    credentials: 'include',
  });
  if (!res.ok) {
    throw new Error(`getParts failed: ${res.status}`);
  }
  return res.json();
}

export async function uploadPartsExcel(file: File, sellerName: string): Promise<{ jobId: string }> {
  const form = new FormData();
  form.append('file', file);
  form.append('sellerName', sellerName);

  const res = await fetch(`${API_BASE}/api/parts/upload`, {
    method: 'POST',
    credentials: 'include',
    body: form,
  });
  if (res.status === 401) {
    throw new PartsUnauthorizedError('Not logged in');
  }
  if (!res.ok) {
    throw new Error(`uploadPartsExcel failed: ${res.status}`);
  }
  return res.json();
}

export async function getUploadStatus(jobId: string): Promise<UploadJob> {
  const res = await fetch(`${API_BASE}/api/parts/upload/${jobId}/status`, {
    credentials: 'include',
  });
  if (!res.ok) {
    throw new Error(`getUploadStatus failed: ${res.status}`);
  }
  return res.json();
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `cd /Users/frontend/workspace/me-github/autopulse && npx vitest run src/api/parts.test.ts`

Expected: PASS, all 7 tests green.

- [ ] **Step 6: Commit**

```bash
git add src/api/parts.ts src/api/parts.test.ts package.json package-lock.json vitest.config.ts 2>/dev/null
git commit -m "feat(parts): add typed parts API client"
```

---

### Task 2: `ModelTabs` component

**Files:**
- Create: `src/components/ModelTabs.tsx`
- Create: `src/components/ModelTabs.module.css`
- Test: `src/components/ModelTabs.test.tsx`

**Interfaces:**
- Produces:
  ```tsx
  export interface ModelTabsProps {
    activeModel: string;
    onModelChange: (model: string) => void;
  }
  export default function ModelTabs(props: ModelTabsProps): JSX.Element
  ```
  Model keys used: `'model3' | 'modely' | 'models' | 'modelx' | 'cybertruck'` (must match backend's `ValidModels`/`SheetNameToModel` exactly — see backend plan Task 4). Consumed by Task 5 (Parts page).

- [ ] **Step 1: Check testing-library availability**

Run: `cd /Users/frontend/workspace/me-github/autopulse && grep -i "testing-library" package.json`

If absent, install:
```bash
npm install -D @testing-library/react @testing-library/jest-dom @testing-library/user-event
```

- [ ] **Step 2: Write the failing test**

```tsx
// src/components/ModelTabs.test.tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ModelTabs from './ModelTabs';

describe('ModelTabs', () => {
  it('renders all five model tabs', () => {
    render(<ModelTabs activeModel="model3" onModelChange={vi.fn()} />);

    expect(screen.getByText('MODEL 3')).toBeInTheDocument();
    expect(screen.getByText('MODEL Y')).toBeInTheDocument();
    expect(screen.getByText('MODEL S')).toBeInTheDocument();
    expect(screen.getByText('MODEL X')).toBeInTheDocument();
    expect(screen.getByText('CYBER TRUCK')).toBeInTheDocument();
  });

  it('marks the active model tab', () => {
    render(<ModelTabs activeModel="modely" onModelChange={vi.fn()} />);

    const activeTab = screen.getByText('MODEL Y');
    expect(activeTab.className).toMatch(/active/);
  });

  it('calls onModelChange with the model key when a tab is clicked', () => {
    const handleChange = vi.fn();
    render(<ModelTabs activeModel="model3" onModelChange={handleChange} />);

    fireEvent.click(screen.getByText('CYBER TRUCK'));

    expect(handleChange).toHaveBeenCalledWith('cybertruck');
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `cd /Users/frontend/workspace/me-github/autopulse && npx vitest run src/components/ModelTabs.test.tsx`

Expected: FAIL (module not found).

- [ ] **Step 4: Write the implementation**

```tsx
// src/components/ModelTabs.tsx
import styles from './ModelTabs.module.css';

export interface ModelTabsProps {
  activeModel: string;
  onModelChange: (model: string) => void;
}

const MODELS: { key: string; label: string }[] = [
  { key: 'model3', label: 'MODEL 3' },
  { key: 'modely', label: 'MODEL Y' },
  { key: 'models', label: 'MODEL S' },
  { key: 'modelx', label: 'MODEL X' },
  { key: 'cybertruck', label: 'CYBER TRUCK' },
];

export default function ModelTabs({ activeModel, onModelChange }: ModelTabsProps) {
  return (
    <div className={styles.tabs}>
      {MODELS.map((m) => (
        <button
          key={m.key}
          type="button"
          className={m.key === activeModel ? `${styles.tab} ${styles.active}` : styles.tab}
          onClick={() => onModelChange(m.key)}
        >
          {m.label}
        </button>
      ))}
    </div>
  );
}
```

```css
/* src/components/ModelTabs.module.css */
.tabs {
  display: flex;
  gap: var(--space-2, 8px);
  overflow-x: auto;
  border-bottom: 1px solid var(--border);
  padding-bottom: 0;
}

.tab {
  background: transparent;
  border: none;
  border-bottom: 2px solid transparent;
  color: var(--text-secondary);
  font-family: var(--font-sans);
  font-weight: 600;
  font-size: 0.9rem;
  padding: 12px 18px;
  cursor: pointer;
  white-space: nowrap;
  transition: color 0.15s ease, border-color 0.15s ease;
}

.tab:hover {
  color: var(--text-primary);
}

.active {
  color: var(--accent);
  border-bottom-color: var(--accent);
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `cd /Users/frontend/workspace/me-github/autopulse && npx vitest run src/components/ModelTabs.test.tsx`

Expected: PASS, all 3 tests green.

- [ ] **Step 6: Commit**

```bash
git add src/components/ModelTabs.tsx src/components/ModelTabs.module.css src/components/ModelTabs.test.tsx package.json package-lock.json
git commit -m "feat(parts): add ModelTabs component"
```

---

### Task 3: `SellerFilterPanel` component

**Files:**
- Create: `src/components/SellerFilterPanel.tsx`
- Create: `src/components/SellerFilterPanel.module.css`
- Test: `src/components/SellerFilterPanel.test.tsx`

**Interfaces:**
- Consumes: `Seller` type from `src/api/parts.ts` (Task 1).
- Produces:
  ```tsx
  export interface SellerFilterPanelProps {
    sellers: Seller[];
    selectedSellerIds: number[];
    onChange: (sellerIds: number[]) => void;
  }
  export default function SellerFilterPanel(props: SellerFilterPanelProps): JSX.Element
  ```
  Empty `selectedSellerIds` means "all sellers" (no filter applied) — matches backend's `PartFilter.SellerIDs` semantics (empty = all). Consumed by Task 5 (Parts page).

- [ ] **Step 1: Write the failing test**

```tsx
// src/components/SellerFilterPanel.test.tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import SellerFilterPanel from './SellerFilterPanel';
import type { Seller } from '../api/parts';

const sellers: Seller[] = [
  { id: 1, name: 'Made in China Store' },
  { id: 2, name: 'OEM Parts AZ' },
];

describe('SellerFilterPanel', () => {
  it('renders one checkbox per seller', () => {
    render(<SellerFilterPanel sellers={sellers} selectedSellerIds={[]} onChange={vi.fn()} />);

    expect(screen.getByLabelText('Made in China Store')).toBeInTheDocument();
    expect(screen.getByLabelText('OEM Parts AZ')).toBeInTheDocument();
  });

  it('checks the box for sellers in selectedSellerIds', () => {
    render(<SellerFilterPanel sellers={sellers} selectedSellerIds={[2]} onChange={vi.fn()} />);

    expect(screen.getByLabelText('Made in China Store')).not.toBeChecked();
    expect(screen.getByLabelText('OEM Parts AZ')).toBeChecked();
  });

  it('calls onChange with the seller added when an unchecked box is clicked', () => {
    const handleChange = vi.fn();
    render(<SellerFilterPanel sellers={sellers} selectedSellerIds={[1]} onChange={handleChange} />);

    fireEvent.click(screen.getByLabelText('OEM Parts AZ'));

    expect(handleChange).toHaveBeenCalledWith([1, 2]);
  });

  it('calls onChange with the seller removed when a checked box is clicked', () => {
    const handleChange = vi.fn();
    render(<SellerFilterPanel sellers={sellers} selectedSellerIds={[1, 2]} onChange={handleChange} />);

    fireEvent.click(screen.getByLabelText('Made in China Store'));

    expect(handleChange).toHaveBeenCalledWith([2]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /Users/frontend/workspace/me-github/autopulse && npx vitest run src/components/SellerFilterPanel.test.tsx`

Expected: FAIL (module not found).

- [ ] **Step 3: Write the implementation**

```tsx
// src/components/SellerFilterPanel.tsx
import type { Seller } from '../api/parts';
import styles from './SellerFilterPanel.module.css';

export interface SellerFilterPanelProps {
  sellers: Seller[];
  selectedSellerIds: number[];
  onChange: (sellerIds: number[]) => void;
}

export default function SellerFilterPanel({ sellers, selectedSellerIds, onChange }: SellerFilterPanelProps) {
  const toggle = (sellerId: number) => {
    if (selectedSellerIds.includes(sellerId)) {
      onChange(selectedSellerIds.filter((id) => id !== sellerId));
    } else {
      onChange([...selectedSellerIds, sellerId]);
    }
  };

  return (
    <div className={styles.panel}>
      <h3 className={styles.heading}>Satıcılar</h3>
      {sellers.map((seller) => (
        <label key={seller.id} className={styles.row}>
          <input
            type="checkbox"
            checked={selectedSellerIds.includes(seller.id)}
            onChange={() => toggle(seller.id)}
            aria-label={seller.name}
          />
          <span>{seller.name}</span>
        </label>
      ))}
    </div>
  );
}
```

```css
/* src/components/SellerFilterPanel.module.css */
.panel {
  background: var(--bg-secondary);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: var(--space-4, 16px);
  min-width: 220px;
  height: fit-content;
}

.heading {
  font-family: var(--font-sans);
  font-size: 0.95rem;
  color: var(--text-primary);
  margin: 0 0 12px;
}

.row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 0;
  color: var(--text-secondary);
  font-size: 0.9rem;
  cursor: pointer;
}

.row input[type='checkbox'] {
  accent-color: var(--accent);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd /Users/frontend/workspace/me-github/autopulse && npx vitest run src/components/SellerFilterPanel.test.tsx`

Expected: PASS, all 4 tests green.

- [ ] **Step 5: Commit**

```bash
git add src/components/SellerFilterPanel.tsx src/components/SellerFilterPanel.module.css src/components/SellerFilterPanel.test.tsx
git commit -m "feat(parts): add SellerFilterPanel component"
```

---

### Task 4: `PartCard`, `PartsGrid`, and `SelectionBar` components

**Files:**
- Create: `src/components/PartCard.tsx`
- Create: `src/components/PartCard.module.css`
- Create: `src/components/PartsGrid.tsx`
- Create: `src/components/PartsGrid.module.css`
- Create: `src/components/SelectionBar.tsx`
- Create: `src/components/SelectionBar.module.css`
- Test: `src/components/PartCard.test.tsx`
- Test: `src/components/PartsGrid.test.tsx`
- Test: `src/components/SelectionBar.test.tsx`

**Interfaces:**
- Consumes: `Part` type from `src/api/parts.ts` (Task 1).
- Produces:
  ```tsx
  export interface PartCardProps {
    part: Part;
    selected: boolean;
    onToggleSelect: (partId: number) => void;
  }
  export default function PartCard(props: PartCardProps): JSX.Element

  export interface PartsGridProps {
    parts: Part[];
    selectedPartIds: number[];
    onToggleSelect: (partId: number) => void;
  }
  export default function PartsGrid(props: PartsGridProps): JSX.Element

  export interface SelectionBarProps {
    count: number;
  }
  export default function SelectionBar(props: SelectionBarProps): JSX.Element
  ```
  Consumed by Task 5 (Parts page).

- [ ] **Step 1: Write the failing tests**

```tsx
// src/components/PartCard.test.tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import PartCard from './PartCard';
import type { Part } from '../api/parts';

const basePart: Part = {
  id: 1,
  sellerId: 1,
  sellerName: 'Made in China Store',
  model: 'model3',
  oem: '1494949-00-A',
  description: 'The front logo of the Tesla MD3',
  yearRange: '2019-2021',
  priceMadeInChina: 1.4,
  imageUrl: 'https://example.com/img.png',
};

describe('PartCard', () => {
  it('renders OEM, description, year, and price', () => {
    render(<PartCard part={basePart} selected={false} onToggleSelect={vi.fn()} />);

    expect(screen.getByText('1494949-00-A')).toBeInTheDocument();
    expect(screen.getByText('The front logo of the Tesla MD3')).toBeInTheDocument();
    expect(screen.getByText('2019-2021')).toBeInTheDocument();
    expect(screen.getByText(/1.4/)).toBeInTheDocument();
  });

  it('renders multiple price tiers when present', () => {
    const part: Part = { ...basePart, priceOriginalNew: 35, priceOriginalUsed: 25 };
    render(<PartCard part={part} selected={false} onToggleSelect={vi.fn()} />);

    expect(screen.getByText(/1.4/)).toBeInTheDocument();
    expect(screen.getByText(/35/)).toBeInTheDocument();
    expect(screen.getByText(/25/)).toBeInTheDocument();
  });

  it('falls back to priceRaw when no structured price fields are set', () => {
    const part: Part = { ...basePart, priceMadeInChina: undefined, priceRaw: 'No stock now' };
    render(<PartCard part={part} selected={false} onToggleSelect={vi.fn()} />);

    expect(screen.getByText('No stock now')).toBeInTheDocument();
  });

  it('calls onToggleSelect with the part id when the checkbox is clicked', () => {
    const handleToggle = vi.fn();
    render(<PartCard part={basePart} selected={false} onToggleSelect={handleToggle} />);

    fireEvent.click(screen.getByRole('checkbox'));

    expect(handleToggle).toHaveBeenCalledWith(1);
  });

  it('reflects the selected prop on the checkbox', () => {
    render(<PartCard part={basePart} selected={true} onToggleSelect={vi.fn()} />);

    expect(screen.getByRole('checkbox')).toBeChecked();
  });
});
```

```tsx
// src/components/PartsGrid.test.tsx
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import PartsGrid from './PartsGrid';
import type { Part } from '../api/parts';

const parts: Part[] = [
  { id: 1, sellerId: 1, sellerName: 'A', model: 'model3', description: 'Part one' },
  { id: 2, sellerId: 1, sellerName: 'A', model: 'model3', description: 'Part two' },
];

describe('PartsGrid', () => {
  it('renders one card per part', () => {
    render(<PartsGrid parts={parts} selectedPartIds={[]} onToggleSelect={vi.fn()} />);

    expect(screen.getByText('Part one')).toBeInTheDocument();
    expect(screen.getByText('Part two')).toBeInTheDocument();
  });

  it('renders an empty state when parts is empty', () => {
    render(<PartsGrid parts={[]} selectedPartIds={[]} onToggleSelect={vi.fn()} />);

    expect(screen.getByText(/tapılmadı/i)).toBeInTheDocument();
  });
});
```

```tsx
// src/components/SelectionBar.test.tsx
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import SelectionBar from './SelectionBar';

describe('SelectionBar', () => {
  it('renders nothing when count is 0', () => {
    const { container } = render(<SelectionBar count={0} />);
    expect(container.firstChild).toBeNull();
  });

  it('renders the count when greater than 0', () => {
    render(<SelectionBar count={3} />);
    expect(screen.getByText(/3/)).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd /Users/frontend/workspace/me-github/autopulse && npx vitest run src/components/PartCard.test.tsx src/components/PartsGrid.test.tsx src/components/SelectionBar.test.tsx`

Expected: FAIL (modules not found).

- [ ] **Step 3: Write `PartCard.tsx`**

```tsx
// src/components/PartCard.tsx
import type { Part } from '../api/parts';
import styles from './PartCard.module.css';

export interface PartCardProps {
  part: Part;
  selected: boolean;
  onToggleSelect: (partId: number) => void;
}

function formatPrice(label: string, value?: number) {
  if (value === undefined) return null;
  return (
    <div key={label} className={styles.priceRow}>
      <span className={styles.priceLabel}>{label}</span>
      <span className={styles.priceValue}>${value}</span>
    </div>
  );
}

export default function PartCard({ part, selected, onToggleSelect }: PartCardProps) {
  const hasStructuredPrice =
    part.priceMadeInChina !== undefined ||
    part.priceOriginalNew !== undefined ||
    part.priceOriginalUsed !== undefined;

  return (
    <div className={styles.card}>
      <label className={styles.checkboxWrap}>
        <input
          type="checkbox"
          checked={selected}
          onChange={() => onToggleSelect(part.id)}
          aria-label={`Seç: ${part.description ?? part.oem ?? part.id}`}
        />
      </label>
      <div className={styles.imageContainer}>
        {part.imageUrl ? (
          <img src={part.imageUrl} alt={part.description ?? part.oem ?? 'Hissə'} />
        ) : (
          <div className={styles.noImage}>Şəkil yoxdur</div>
        )}
      </div>
      <div className={styles.content}>
        {part.oem && <div className={styles.oem}>{part.oem}</div>}
        {part.description && <p className={styles.description}>{part.description}</p>}
        {part.yearRange && <p className={styles.year}>{part.yearRange}</p>}
        <div className={styles.prices}>
          {hasStructuredPrice ? (
            <>
              {formatPrice('Made in China', part.priceMadeInChina)}
              {formatPrice('Original new', part.priceOriginalNew)}
              {formatPrice('Original used', part.priceOriginalUsed)}
            </>
          ) : (
            part.priceRaw && <div className={styles.priceRawText}>{part.priceRaw}</div>
          )}
        </div>
        <div className={styles.seller}>{part.sellerName}</div>
      </div>
    </div>
  );
}
```

```css
/* src/components/PartCard.module.css */
.card {
  position: relative;
  background: var(--bg-secondary);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  transition: transform 0.2s ease, border-color 0.2s ease;
}

.card:hover {
  border-color: var(--border-strong);
  transform: translateY(-3px);
}

.checkboxWrap {
  position: absolute;
  top: 10px;
  left: 10px;
  z-index: 1;
  background: var(--scrim);
  border-radius: var(--radius-sm);
  padding: 4px;
}

.imageContainer {
  width: 100%;
  aspect-ratio: 1 / 1;
  background: var(--bg-elevated);
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

.imageContainer img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.noImage {
  color: var(--text-tertiary);
  font-size: 0.8rem;
}

.content {
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.oem {
  font-family: var(--font-sans);
  font-size: 0.8rem;
  color: var(--text-tertiary);
}

.description {
  font-size: 0.9rem;
  color: var(--text-primary);
  margin: 0;
}

.year {
  font-size: 0.8rem;
  color: var(--text-secondary);
  margin: 0;
}

.prices {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 4px;
}

.priceRow {
  display: flex;
  justify-content: space-between;
  font-size: 0.85rem;
}

.priceLabel {
  color: var(--text-tertiary);
}

.priceValue {
  color: var(--accent);
  font-weight: 600;
}

.priceRawText {
  color: var(--text-secondary);
  font-size: 0.85rem;
  font-style: italic;
}

.seller {
  font-size: 0.75rem;
  color: var(--text-tertiary);
  margin-top: 6px;
}
```

- [ ] **Step 4: Write `PartsGrid.tsx`**

```tsx
// src/components/PartsGrid.tsx
import type { Part } from '../api/parts';
import PartCard from './PartCard';
import styles from './PartsGrid.module.css';

export interface PartsGridProps {
  parts: Part[];
  selectedPartIds: number[];
  onToggleSelect: (partId: number) => void;
}

export default function PartsGrid({ parts, selectedPartIds, onToggleSelect }: PartsGridProps) {
  if (parts.length === 0) {
    return <p className={styles.empty}>Heç bir hissə tapılmadı.</p>;
  }

  return (
    <div className={styles.grid}>
      {parts.map((part) => (
        <PartCard
          key={part.id}
          part={part}
          selected={selectedPartIds.includes(part.id)}
          onToggleSelect={onToggleSelect}
        />
      ))}
    </div>
  );
}
```

```css
/* src/components/PartsGrid.module.css */
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: var(--space-4, 16px);
}

.empty {
  color: var(--text-secondary);
  padding: 40px 0;
  text-align: center;
}
```

- [ ] **Step 5: Write `SelectionBar.tsx`**

```tsx
// src/components/SelectionBar.tsx
import styles from './SelectionBar.module.css';

export interface SelectionBarProps {
  count: number;
}

export default function SelectionBar({ count }: SelectionBarProps) {
  if (count === 0) return null;

  return (
    <div className={styles.bar}>
      {count} məhsul seçildi
    </div>
  );
}
```

```css
/* src/components/SelectionBar.module.css */
.bar {
  position: sticky;
  bottom: 0;
  background: var(--bg-elevated);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius);
  padding: 10px 18px;
  color: var(--text-primary);
  font-size: 0.9rem;
  box-shadow: var(--shadow-md);
  width: fit-content;
  margin: 12px auto 0;
}
```

- [ ] **Step 6: Run tests to verify they pass**

Run: `cd /Users/frontend/workspace/me-github/autopulse && npx vitest run src/components/PartCard.test.tsx src/components/PartsGrid.test.tsx src/components/SelectionBar.test.tsx`

Expected: PASS, all tests green (5 + 2 + 2 = 9 tests).

- [ ] **Step 7: Commit**

```bash
git add src/components/PartCard.tsx src/components/PartCard.module.css src/components/PartCard.test.tsx \
        src/components/PartsGrid.tsx src/components/PartsGrid.module.css src/components/PartsGrid.test.tsx \
        src/components/SelectionBar.tsx src/components/SelectionBar.module.css src/components/SelectionBar.test.tsx
git commit -m "feat(parts): add PartCard, PartsGrid, and SelectionBar components"
```

---

### Task 5: `Parts` page (`/hisseler`)

**Files:**
- Create: `src/pages/Parts.tsx`
- Create: `src/pages/Parts.module.css`
- Modify: `src/App.tsx`
- Test: `src/pages/Parts.test.tsx`

**Interfaces:**
- Consumes: `getSellers`, `getParts` from `src/api/parts.ts` (Task 1); `ModelTabs` (Task 2); `SellerFilterPanel` (Task 3); `PartsGrid`, `SelectionBar` (Task 4).
- Produces: page mounted at route `/hisseler`, and a page-level component `export default function Parts(): JSX.Element` for App.tsx to import.

- [ ] **Step 1: Write the failing test**

```tsx
// src/pages/Parts.test.tsx
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Parts from './Parts';
import * as partsApi from '../api/parts';

describe('Parts page', () => {
  beforeEach(() => {
    vi.spyOn(partsApi, 'getSellers').mockResolvedValue([
      { id: 1, name: 'Made in China Store' },
      { id: 2, name: 'OEM Parts AZ' },
    ]);
    vi.spyOn(partsApi, 'getParts').mockResolvedValue({
      parts: [
        { id: 1, sellerId: 1, sellerName: 'Made in China Store', model: 'model3', description: 'Front logo' },
      ],
      total: 1,
    });
  });

  it('loads sellers and parts for the default model on mount', async () => {
    render(
      <MemoryRouter>
        <Parts />
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('Front logo')).toBeInTheDocument());
    expect(partsApi.getParts).toHaveBeenCalledWith(expect.objectContaining({ model: 'model3' }));
  });

  it('re-fetches parts with the new model when a tab is clicked', async () => {
    render(
      <MemoryRouter>
        <Parts />
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('Front logo')).toBeInTheDocument());

    fireEvent.click(screen.getByText('MODEL Y'));

    await waitFor(() =>
      expect(partsApi.getParts).toHaveBeenLastCalledWith(expect.objectContaining({ model: 'modely' }))
    );
  });

  it('re-fetches parts with selected seller ids when a seller checkbox is toggled', async () => {
    render(
      <MemoryRouter>
        <Parts />
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByLabelText('OEM Parts AZ')).toBeInTheDocument());

    fireEvent.click(screen.getByLabelText('OEM Parts AZ'));

    await waitFor(() =>
      expect(partsApi.getParts).toHaveBeenLastCalledWith(expect.objectContaining({ sellerIds: [2] }))
    );
  });

  it('shows the selection bar count after selecting a part card checkbox', async () => {
    render(
      <MemoryRouter>
        <Parts />
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText('Front logo')).toBeInTheDocument());

    const checkboxes = screen.getAllByRole('checkbox').filter((el) => el.getAttribute('aria-label')?.startsWith('Seç'));
    fireEvent.click(checkboxes[0]);

    await waitFor(() => expect(screen.getByText(/1 məhsul seçildi/)).toBeInTheDocument());
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /Users/frontend/workspace/me-github/autopulse && npx vitest run src/pages/Parts.test.tsx`

Expected: FAIL (module not found).

- [ ] **Step 3: Write the implementation**

```tsx
// src/pages/Parts.tsx
import { useEffect, useState } from 'react';
import ModelTabs from '../components/ModelTabs';
import SellerFilterPanel from '../components/SellerFilterPanel';
import PartsGrid from '../components/PartsGrid';
import SelectionBar from '../components/SelectionBar';
import { getSellers, getParts } from '../api/parts';
import type { Seller, Part } from '../api/parts';
import styles from './Parts.module.css';

export default function Parts() {
  const [activeModel, setActiveModel] = useState('model3');
  const [sellers, setSellers] = useState<Seller[]>([]);
  const [selectedSellerIds, setSelectedSellerIds] = useState<number[]>([]);
  const [parts, setParts] = useState<Part[]>([]);
  const [total, setTotal] = useState(0);
  const [selectedPartIds, setSelectedPartIds] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getSellers()
      .then(setSellers)
      .catch((error) => console.error('Failed to fetch sellers:', error));
  }, []);

  useEffect(() => {
    setLoading(true);
    getParts({ model: activeModel, sellerIds: selectedSellerIds })
      .then((result) => {
        setParts(result.parts);
        setTotal(result.total);
      })
      .catch((error) => console.error('Failed to fetch parts:', error))
      .finally(() => setLoading(false));
  }, [activeModel, selectedSellerIds]);

  const toggleSelect = (partId: number) => {
    setSelectedPartIds((prev) =>
      prev.includes(partId) ? prev.filter((id) => id !== partId) : [...prev, partId]
    );
  };

  return (
    <div className={styles.page}>
      <ModelTabs activeModel={activeModel} onModelChange={setActiveModel} />
      <div className={styles.container}>
        <SellerFilterPanel
          sellers={sellers}
          selectedSellerIds={selectedSellerIds}
          onChange={setSelectedSellerIds}
        />
        <div className={styles.content}>
          <div className={styles.header}>
            <h1>Ehtiyat Hissələri</h1>
            <p className={styles.count}>{loading ? 'Yüklənir...' : `${total} hissə tapıldı`}</p>
          </div>
          {loading ? (
            <p className={styles.loading}>Yüklənir...</p>
          ) : (
            <PartsGrid parts={parts} selectedPartIds={selectedPartIds} onToggleSelect={toggleSelect} />
          )}
        </div>
      </div>
      <SelectionBar count={selectedPartIds.length} />
    </div>
  );
}
```

```css
/* src/pages/Parts.module.css */
.page {
  max-width: 1400px;
  margin: 0 auto;
  padding: var(--space-4, 16px);
}

.container {
  display: flex;
  gap: var(--space-4, 16px);
  margin-top: var(--space-4, 16px);
}

.content {
  flex: 1;
}

.header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: var(--space-4, 16px);
}

.header h1 {
  color: var(--text-primary);
  font-family: var(--font-display);
  font-size: 1.5rem;
  margin: 0;
}

.count {
  color: var(--text-secondary);
  font-size: 0.9rem;
}

.loading {
  color: var(--text-secondary);
  padding: 40px 0;
  text-align: center;
}
```

- [ ] **Step 4: Register the route in `src/App.tsx`**

Add the import near the other page imports:
```tsx
import Parts from './pages/Parts';
```

Add the route inside the existing `<Routes>` block, next to the other top-level routes (e.g. right after `<Route path="/muqayise" element={<Compare />} />`):
```tsx
<Route path="/hisseler" element={<Parts />} />
```

- [ ] **Step 5: Run test to verify it passes**

Run: `cd /Users/frontend/workspace/me-github/autopulse && npx vitest run src/pages/Parts.test.tsx`

Expected: PASS, all 4 tests green.

- [ ] **Step 6: Verify the whole app still builds**

Run: `cd /Users/frontend/workspace/me-github/autopulse && npm run build`

Expected: exits 0, no TypeScript errors.

- [ ] **Step 7: Commit**

```bash
git add src/pages/Parts.tsx src/pages/Parts.module.css src/pages/Parts.test.tsx src/App.tsx
git commit -m "feat(parts): add Parts catalog page at /hisseler"
```

---

### Task 6: `PartsUploadPage` (`/magazam/hisseler-yukle`)

**Files:**
- Create: `src/pages/shop/PartsUploadPage.tsx`
- Create: `src/pages/shop/PartsUploadPage.module.css`
- Modify: `src/App.tsx`
- Test: `src/pages/shop/PartsUploadPage.test.tsx`

**Interfaces:**
- Consumes: `uploadPartsExcel`, `getUploadStatus`, `PartsUnauthorizedError` from `src/api/parts.ts` (Task 1). Follows the same page shape as `src/pages/shop/MyShop.tsx` (check that file briefly for the exact auth-redirect pattern used elsewhere in `pages/shop/`, e.g. how it reacts to an unauthorized API error, before writing this).
- Produces: page mounted at `/magazam/hisseler-yukle`, `export default function PartsUploadPage(): JSX.Element`.

- [ ] **Step 1: Read the existing shop-auth pattern**

Run: `cd /Users/frontend/workspace/me-github/autopulse && grep -n "ShopUnauthorizedError\|useNavigate\|navigate(" src/pages/shop/MyShop.tsx | head -10`

Use whatever redirect-on-401 pattern that file shows (e.g. `navigate('/magaza-giris')` on catching the unauthorized error) — match it exactly rather than inventing a new one.

- [ ] **Step 2: Write the failing test**

```tsx
// src/pages/shop/PartsUploadPage.test.tsx
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import PartsUploadPage from './PartsUploadPage';
import * as partsApi from '../../api/parts';

describe('PartsUploadPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('uploads the selected file and polls status until done', async () => {
    vi.spyOn(partsApi, 'uploadPartsExcel').mockResolvedValue({ jobId: 'job-1' });
    const statusSpy = vi
      .spyOn(partsApi, 'getUploadStatus')
      .mockResolvedValueOnce({ id: 'job-1', status: 'processing', processed: 10, total: 100 })
      .mockResolvedValueOnce({ id: 'job-1', status: 'done', processed: 100, total: 100 });

    render(
      <MemoryRouter>
        <PartsUploadPage />
      </MemoryRouter>
    );

    const file = new File(['dummy'], 'parts.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const fileInput = screen.getByLabelText(/fayl seç/i) as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [file] } });

    const sellerNameInput = screen.getByLabelText(/satıcı adı/i);
    fireEvent.change(sellerNameInput, { target: { value: 'Test Seller' } });

    fireEvent.click(screen.getByRole('button', { name: /yüklə/i }));

    await waitFor(() => expect(partsApi.uploadPartsExcel).toHaveBeenCalledWith(file, 'Test Seller'));
    await waitFor(() => expect(screen.getByText(/100\/100/)).toBeInTheDocument(), { timeout: 3000 });
    expect(statusSpy).toHaveBeenCalled();
  });

  it('shows an error message if upload fails with a non-auth error', async () => {
    vi.spyOn(partsApi, 'uploadPartsExcel').mockRejectedValue(new Error('network error'));

    render(
      <MemoryRouter>
        <PartsUploadPage />
      </MemoryRouter>
    );

    const file = new File(['dummy'], 'parts.xlsx');
    fireEvent.change(screen.getByLabelText(/fayl seç/i), { target: { files: [file] } });
    fireEvent.change(screen.getByLabelText(/satıcı adı/i), { target: { value: 'Test Seller' } });
    fireEvent.click(screen.getByRole('button', { name: /yüklə/i }));

    await waitFor(() => expect(screen.getByText(/xəta/i)).toBeInTheDocument());
  });

  it('disables the upload button until a file is chosen', () => {
    render(
      <MemoryRouter>
        <PartsUploadPage />
      </MemoryRouter>
    );

    expect(screen.getByRole('button', { name: /yüklə/i })).toBeDisabled();
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `cd /Users/frontend/workspace/me-github/autopulse && npx vitest run src/pages/shop/PartsUploadPage.test.tsx`

Expected: FAIL (module not found).

- [ ] **Step 4: Write the implementation**

```tsx
// src/pages/shop/PartsUploadPage.tsx
import { useEffect, useRef, useState } from 'react';
import { uploadPartsExcel, getUploadStatus, PartsUnauthorizedError } from '../../api/parts';
import type { UploadJob } from '../../api/parts';
import styles from './PartsUploadPage.module.css';

export default function PartsUploadPage() {
  const [file, setFile] = useState<File | null>(null);
  const [sellerName, setSellerName] = useState('');
  const [job, setJob] = useState<UploadJob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  const handleUpload = async () => {
    if (!file) return;
    setError(null);
    setSubmitting(true);
    try {
      const { jobId } = await uploadPartsExcel(file, sellerName);
      setJob({ id: jobId, status: 'pending', processed: 0, total: 0 });

      pollRef.current = setInterval(async () => {
        try {
          const status = await getUploadStatus(jobId);
          setJob(status);
          if (status.status === 'done' || status.status === 'failed') {
            if (pollRef.current) clearInterval(pollRef.current);
          }
        } catch (pollError) {
          console.error('Failed polling upload status:', pollError);
        }
      }, 1000);
    } catch (uploadError) {
      if (uploadError instanceof PartsUnauthorizedError) {
        window.location.href = '/magaza-giris';
        return;
      }
      setError('Yükləmə zamanı xəta baş verdi.');
      console.error('Upload failed:', uploadError);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={styles.page}>
      <h1>Ehtiyat Hissələri Excel Yüklə</h1>

      <label className={styles.field}>
        Satıcı adı
        <input
          type="text"
          value={sellerName}
          onChange={(e) => setSellerName(e.target.value)}
          placeholder="Məs: Made in China Store"
        />
      </label>

      <label className={styles.field}>
        Fayl seç (.xlsx)
        <input
          type="file"
          accept=".xlsx"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
      </label>

      <button type="button" onClick={handleUpload} disabled={!file || submitting}>
        {submitting ? 'Yüklənir...' : 'Yüklə'}
      </button>

      {error && <p className={styles.error}>Xəta: {error}</p>}

      {job && (
        <div className={styles.status}>
          <p>Status: {job.status}</p>
          {job.total > 0 && (
            <p>
              {job.processed}/{job.total}
            </p>
          )}
          {job.status === 'failed' && job.error && <p className={styles.error}>Xəta: {job.error}</p>}
          {job.status === 'done' && <p className={styles.success}>Yükləmə tamamlandı.</p>}
        </div>
      )}
    </div>
  );
}
```

```css
/* src/pages/shop/PartsUploadPage.module.css */
.page {
  max-width: 480px;
  margin: 40px auto;
  padding: var(--space-4, 16px);
  background: var(--bg-secondary);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
}

.page h1 {
  color: var(--text-primary);
  font-family: var(--font-display);
  font-size: 1.3rem;
  margin-bottom: 20px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 16px;
  color: var(--text-secondary);
  font-size: 0.9rem;
}

.field input {
  background: var(--bg-elevated);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 8px 10px;
  color: var(--text-primary);
}

.status {
  margin-top: 16px;
  color: var(--text-secondary);
}

.error {
  color: var(--error);
}

.success {
  color: var(--success);
}
```

- [ ] **Step 5: Register the route in `src/App.tsx`**

Add the import:
```tsx
import PartsUploadPage from './pages/shop/PartsUploadPage';
```

Add the route next to the other `/magazam/...` routes:
```tsx
<Route path="/magazam/hisseler-yukle" element={<PartsUploadPage />} />
```

- [ ] **Step 6: Run test to verify it passes**

Run: `cd /Users/frontend/workspace/me-github/autopulse && npx vitest run src/pages/shop/PartsUploadPage.test.tsx`

Expected: PASS, all 3 tests green.

- [ ] **Step 7: Verify the whole app builds**

Run: `cd /Users/frontend/workspace/me-github/autopulse && npm run build`

Expected: exits 0, no TypeScript errors.

- [ ] **Step 8: Commit**

```bash
git add src/pages/shop/PartsUploadPage.tsx src/pages/shop/PartsUploadPage.module.css src/pages/shop/PartsUploadPage.test.tsx src/App.tsx
git commit -m "feat(parts): add shop parts upload page at /magazam/hisseler-yukle"
```

---

### Task 7: Add a "Hissələr" nav link to `Header`

**Files:**
- Modify: `src/components/Header.tsx`
- Test: `src/components/Header.test.tsx` (create if it doesn't already exist; if it exists, add to it instead of overwriting)

**Interfaces:**
- Consumes: none new — this task just adds a `<Link to="/hisseler">` alongside the existing nav links in `Header.tsx`.

- [ ] **Step 1: Read the current Header nav structure**

Run: `cd /Users/frontend/workspace/me-github/autopulse && cat src/components/Header.tsx`

Identify the exact JSX block where nav links (`/elanlar`, `/qiymetler`, etc.) are listed, and check whether `src/components/Header.test.tsx` already exists.

- [ ] **Step 2: Write the failing test**

If `Header.test.tsx` does not exist, create it with at minimum this test (adapt imports/providers to match what `Header.tsx` actually requires — check for `AuthContext`/`ThemeContext` wrapping needs first):

```tsx
// src/components/Header.test.tsx
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Header from './Header';

describe('Header', () => {
  it('renders a link to the parts catalog', () => {
    render(
      <MemoryRouter>
        <Header />
      </MemoryRouter>
    );

    const link = screen.getByRole('link', { name: /hissələr/i });
    expect(link).toHaveAttribute('href', '/hisseler');
  });
});
```

If `Header.test.tsx` already exists, add this `it(...)` block inside its existing `describe`, matching whatever provider-wrapping that file already sets up (it may need `AuthProvider`/`ThemeProvider` — copy the existing test file's setup, don't invent a different one).

- [ ] **Step 3: Run test to verify it fails**

Run: `cd /Users/frontend/workspace/me-github/autopulse && npx vitest run src/components/Header.test.tsx`

Expected: FAIL (no matching link found).

- [ ] **Step 4: Add the nav link in `Header.tsx`**

Add a `<Link to="/hisseler">Hissələr</Link>` next to the existing top-level nav links (e.g. beside the `/elanlar` link), matching the existing links' exact JSX shape (className, wrapping element) rather than introducing new markup patterns.

- [ ] **Step 5: Run test to verify it passes**

Run: `cd /Users/frontend/workspace/me-github/autopulse && npx vitest run src/components/Header.test.tsx`

Expected: PASS.

- [ ] **Step 6: Verify the whole app builds**

Run: `cd /Users/frontend/workspace/me-github/autopulse && npm run build`

Expected: exits 0.

- [ ] **Step 7: Commit**

```bash
git add src/components/Header.tsx src/components/Header.test.tsx
git commit -m "feat(parts): add Hissələr nav link to Header"
```

---

## Plan Self-Review Notes

- **Spec coverage:** model tabs ✓ (Task 2), seller checkbox filter ✓ (Task 3), part card grid with images/OEM/description/year/multi-tier prices ✓ (Task 4), bulk-selection UI state (no functional bulk action, per spec's "Əhatə xaricində") ✓ (Task 4 SelectionBar + Task 5 wiring), public catalog page ✓ (Task 5), authenticated upload page with progress polling ✓ (Task 6), navigation entry point ✓ (Task 7).
- **Not covered here (backend plan handles it):** migration, Go excel parser, price-text regex parsing, upload job runner, HTTP endpoints.
- **Corrected from the original spec draft:** target repo is `me-github/autopulse` (the real, already-built app), not `react-practice`; CSS accent color follows the app's real `--accent: #FF9466` (orange) rather than the spec's originally-imagined cyan, since new components must visually match the live app.
- **Type consistency check:** `Part`, `Seller`, `PartsFilter`, `PartsListResult`, `UploadJob` types are defined once in Task 1 and referenced identically by every later task's props and test mocks.
