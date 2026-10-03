# MyTeslaHubs Blog — Phase 3 (Mobile Admin) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a **Bloq** tab to the mobile-admin phone app with two sub-screens — **Kateqoriyalar** (create/rename/delete
categories and subcategories, each with a per-language name) and **Məqalələr** (create/edit/publish posts with
per-language title/excerpt/Markdown body) — wired to the `/api/blog/*` endpoints built in Phase 1.

**Architecture:** New screen files under `mobile-admin/src/`, following the exact patterns already used by
`CargoScreen.js` (list + create/edit modal, admin CRUD) and `ProductsScreen.js`/`TranslationEditor.js`/`LocaleTabs.js`
(per-language editing with coverage dots). One new top-level tab in `App.tsx`; the new screen itself manages its own
Kateqoriyalar/Məqalələr sub-navigation as local state (not a second App-level tab), matching the design decision made
during brainstorming. No backend or site changes in this phase.

**Tech Stack:** React Native (the existing `mobile-admin` app), `authFetch` from `src/auth.js` for authenticated
requests, the existing `LOCALES`/`DEFAULT_LOCALE` constants from `src/locales.js`.

## Global Constraints

- Backend base URL for every fetch in this phase: `https://myteslahubs.com/api/blog` (same hard-coded-URL pattern as
  `CargoScreen.js`'s `const API_URL = 'https://myteslahubs.com/api/cargo-companies';` — this codebase does not use an
  env-based API base in mobile-admin, so don't introduce one here).
- Supported locales for category/subcategory/post names: **all 7** including `az` — `src/locales.js`'s full `LOCALES`
  array (not `TRANSLATION_LOCALES`, which excludes `az`). This differs from the product-translation screens because
  Phase 1's backend treats `az` as a normal nameable locale for blog categories/subcategories/posts (the `az` fallback
  anchor), not as a separate base-language column the way product `name`/`category` are.
- Cover image: **URL only**, no device picker/upload in this phase (confirmed in brainstorming) — a single text input
  for `coverImageUrl`, exactly like `CargoScreen.js`'s plain-text fields; no `ZoomableImage`/image-picker code needed.
- Every admin-only write already requires a valid admin token via `authFetch`, which attaches it automatically — no
  extra auth code needed in this phase's screens.
- Match the codebase's existing style: function components, `StyleSheet.create` at the bottom of each file,
  `Alert.alert` for errors and destructive-action confirmations, `TouchableOpacity` for buttons, `TextInput` for text
  fields — do not introduce a new UI library or pattern.
- `mobile-admin`'s test command is `cd mobile-admin && npm test` (Jest). The existing `App.test.tsx` fails to compile
  for an unrelated, pre-existing reason (a Firebase/jest-environment issue predating this feature — confirmed in this
  project's history); this plan's new test file (`orderStatus.test.js`-style, see Task 1) must pass on its own even
  though the full `npm test` run shows that one pre-existing failing suite alongside it.

---

### Task 1: `blogApi.js` — pure request-shaping helpers, category/subcategory CRUD screen

**Files:**
- Create: `mobile-admin/src/blogApi.js`
- Create: `mobile-admin/src/BlogCategoriesScreen.js`
- Test: `mobile-admin/__tests__/blogApi.test.js`

**Interfaces:**
- Consumes: `authFetch` from `./auth`; `LOCALES`, `DEFAULT_LOCALE` from `./locales`.
- Produces:
  - `export const BLOG_API_URL = 'https://myteslahubs.com/api/blog';` (Task 2 reuses this constant for post endpoints).
  - `export function categoryDisplayName(category)` — returns `category.names?.az || category.slug` (a pure helper
    used by both this task's list UI and Task 2's category/subcategory pickers, so a category with no `az` name yet
    still has a readable label instead of showing blank).
  - `export function subcategoriesOf(category)` — returns `category.subcategories || []` (trivial, but gives Task 2 a
    single place to change if the API shape changes).
  - `BlogCategoriesScreen` (default export of `BlogCategoriesScreen.js`): a full-screen component with no props,
    rendered by `BlogScreen` (Task 3) when its "Kateqoriyalar" sub-tab is active.

- [ ] **Step 1: Write the failing test for the pure helpers**

Create `mobile-admin/__tests__/blogApi.test.js`:

```javascript
import {categoryDisplayName, subcategoriesOf, BLOG_API_URL} from '../src/blogApi';

test('BLOG_API_URL points at the blog endpoint', () => {
  expect(BLOG_API_URL).toBe('https://myteslahubs.com/api/blog');
});

test('categoryDisplayName prefers the az name, falls back to slug', () => {
  expect(categoryDisplayName({slug: 'maintenance', names: {az: 'Baxım', en: 'Maintenance'}})).toBe('Baxım');
  expect(categoryDisplayName({slug: 'maintenance', names: {en: 'Maintenance'}})).toBe('maintenance');
  expect(categoryDisplayName({slug: 'maintenance', names: {}})).toBe('maintenance');
  expect(categoryDisplayName({slug: 'maintenance'})).toBe('maintenance');
});

test('subcategoriesOf returns an empty array when the category has none', () => {
  expect(subcategoriesOf({slug: 'x'})).toEqual([]);
  expect(subcategoriesOf({slug: 'x', subcategories: [{id: 1, slug: 'y'}]})).toEqual([{id: 1, slug: 'y'}]);
});
```

- [ ] **Step 2: Run the test to confirm it fails**

```bash
cd mobile-admin && npx jest __tests__/blogApi.test.js
```
Expected: FAIL — `Cannot find module '../src/blogApi'`.

- [ ] **Step 3: Write `mobile-admin/src/blogApi.js`**

```javascript
// Shared constants and pure helpers for the Bloq tab (BlogCategoriesScreen,
// BlogPostsScreen, BlogPostEditor). Kept separate from the screen files so
// the pure logic (name resolution) is testable without React Native.
export const BLOG_API_URL = 'https://myteslahubs.com/api/blog';

// A category/subcategory's names map may be missing the admin's current
// locale (or be entirely empty for a brand new one) — this mirrors the
// backend's own az-fallback rule (see backend/blog.go's resolveName) so the
// admin sees a readable label everywhere instead of a blank one.
export function categoryDisplayName(category) {
  return category?.names?.az || category?.slug || '';
}

export function subcategoriesOf(category) {
  return category?.subcategories || [];
}
```

- [ ] **Step 4: Run the test to confirm it passes**

```bash
cd mobile-admin && npx jest __tests__/blogApi.test.js
```
Expected: 3 tests PASS.

- [ ] **Step 5: Write `mobile-admin/src/BlogCategoriesScreen.js`**

This follows `CargoScreen.js`'s exact structure (list + modal editor + delete-with-confirmation), adapted for the
two-level category/subcategory shape and per-language names instead of per-field company data.

```javascript
import React, {useCallback, useEffect, useState} from 'react';
import {
  View,
  Text,
  FlatList,
  Modal,
  TextInput,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  Alert,
} from 'react-native';
import {authFetch} from './auth';
import {BLOG_API_URL, categoryDisplayName} from './blogApi';
import {LOCALES, DEFAULT_LOCALE} from './locales';

// Admin screen for blog categories and their subcategories. Categories are
// not a fixed list (unlike product categories' free-text field) — they are
// their own rows, each nameable per language, because a post's category
// chip and the site's filter chips need a stable id plus a translated name.
export default function BlogCategoriesScreen() {
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [expandedId, setExpandedId] = useState(null);
  // nameEditor: {kind: 'category'|'subcategory', id, slug, names} | null
  const [nameEditor, setNameEditor] = useState(null);
  // newItem: {kind: 'category'|'subcategory', categoryId?} | null — the
  // "create" flow starts by asking for a slug, then opens nameEditor.
  const [newItem, setNewItem] = useState(null);
  const [newSlug, setNewSlug] = useState('');
  const [creating, setCreating] = useState(false);

  const load = useCallback(() => {
    setError(false);
    return authFetch(`${BLOG_API_URL}/categories?lang=${DEFAULT_LOCALE}`)
      .then(response => {
        if (!response.ok) throw new Error('bad response');
        return response.json();
      })
      .then(data => setCategories(data || []))
      .catch(() => setError(true));
  }, []);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  async function createSlug() {
    const slug = newSlug.trim().toLowerCase();
    if (!/^[a-z0-9-]{2,60}$/.test(slug)) {
      Alert.alert('Xəta', 'Slug 2-60 simvol, yalnız kiçik hərf, rəqəm və tire ola bilər.');
      return;
    }
    setCreating(true);
    try {
      const url = newItem.kind === 'category' ? `${BLOG_API_URL}/categories` : `${BLOG_API_URL}/subcategories`;
      const body =
        newItem.kind === 'category' ? {slug} : {slug, categoryId: newItem.categoryId};
      const response = await authFetch(url, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        Alert.alert('Xəta', 'Slug artıq mövcuddur və ya düzgün deyil.');
        return;
      }
      const created = await response.json();
      setNewItem(null);
      setNewSlug('');
      await load();
      setNameEditor({kind: newItem.kind, id: created.id, slug: created.slug, names: {}});
    } catch {
      Alert.alert('Xəta', 'Yaradılmadı. Yenidən cəhd edin.');
    } finally {
      setCreating(false);
    }
  }

  async function saveName(locale, name) {
    const {kind, id} = nameEditor;
    const url =
      kind === 'category'
        ? `${BLOG_API_URL}/categories/${id}/translations/${locale}`
        : `${BLOG_API_URL}/subcategories/${id}/translations/${locale}`;
    const response = await authFetch(url, {
      method: 'PUT',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({name}),
    });
    if (!response.ok) throw new Error('bad response');
    setNameEditor(prev => (prev ? {...prev, names: {...prev.names, [locale]: name}} : prev));
    await load();
  }

  function confirmDelete(kind, id, label) {
    Alert.alert(
      'Sil',
      `"${label}" silinsin?`,
      [
        {text: 'Ləğv et', style: 'cancel'},
        {
          text: 'Sil',
          style: 'destructive',
          onPress: async () => {
            const url =
              kind === 'category' ? `${BLOG_API_URL}/categories/${id}` : `${BLOG_API_URL}/subcategories/${id}`;
            const response = await authFetch(url, {method: 'DELETE'});
            if (response.status === 400) {
              Alert.alert(
                'Silinmədi',
                kind === 'category'
                  ? 'Bu kateqoriyada alt-kateqoriyalar var. Əvvəlcə onları silin.'
                  : 'Bu alt-kateqoriyada məqalələr var. Əvvəlcə onları silin və ya köçürün.',
              );
              return;
            }
            if (!response.ok) {
              Alert.alert('Xəta', 'Silinmədi.');
              return;
            }
            load();
          },
        },
      ],
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.header}>Kateqoriyalar</Text>
        <TouchableOpacity
          style={styles.addButton}
          onPress={() => {
            setNewItem({kind: 'category'});
            setNewSlug('');
          }}>
          <Text style={styles.addButtonText}>+ Kateqoriya</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.centerBox}>
          <Text>Yüklənir...</Text>
        </View>
      ) : error ? (
        <View style={styles.centerBox}>
          <Text style={styles.errorText}>Yüklənə bilmədi.</Text>
          <TouchableOpacity onPress={load}>
            <Text style={styles.link}>Yenidən cəhd et</Text>
          </TouchableOpacity>
        </View>
      ) : categories.length === 0 ? (
        <View style={styles.centerBox}>
          <Text>Hələ kateqoriya yoxdur.</Text>
        </View>
      ) : (
        <FlatList
          data={categories}
          keyExtractor={item => String(item.id)}
          contentContainerStyle={styles.list}
          renderItem={({item}) => (
            <View style={styles.card}>
              <TouchableOpacity
                style={styles.cardHeader}
                onPress={() => setExpandedId(expandedId === item.id ? null : item.id)}>
                <Text style={styles.cardName}>{categoryDisplayName(item)}</Text>
                <Text style={styles.cardSlug}>{item.slug}</Text>
              </TouchableOpacity>
              <View style={styles.actions}>
                <TouchableOpacity
                  onPress={() =>
                    setNameEditor({kind: 'category', id: item.id, slug: item.slug, names: item.names || {}})
                  }>
                  <Text style={styles.link}>Adları dəyiş</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => confirmDelete('category', item.id, categoryDisplayName(item))}>
                  <Text style={styles.danger}>Sil</Text>
                </TouchableOpacity>
              </View>
              {expandedId === item.id && (
                <View style={styles.subList}>
                  {(item.subcategories || []).map(sub => (
                    <View style={styles.subRow} key={sub.id}>
                      <Text style={styles.subName}>
                        {categoryDisplayName(sub)} · {sub.slug}
                      </Text>
                      <View style={styles.actions}>
                        <TouchableOpacity
                          onPress={() =>
                            setNameEditor({kind: 'subcategory', id: sub.id, slug: sub.slug, names: sub.names || {}})
                          }>
                          <Text style={styles.link}>Adları dəyiş</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => confirmDelete('subcategory', sub.id, categoryDisplayName(sub))}>
                          <Text style={styles.danger}>Sil</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))}
                  <TouchableOpacity
                    style={styles.addSubButton}
                    onPress={() => {
                      setNewItem({kind: 'subcategory', categoryId: item.id});
                      setNewSlug('');
                    }}>
                    <Text style={styles.addButtonText}>+ Alt-kateqoriya</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          )}
        />
      )}

      {/* Step 1 of creating: ask for a slug. */}
      <Modal visible={!!newItem} animationType="slide" onRequestClose={() => setNewItem(null)}>
        <SafeAreaView style={styles.container}>
          <ScrollView contentContainerStyle={styles.form}>
            <Text style={styles.header}>
              {newItem?.kind === 'category' ? 'Yeni kateqoriya' : 'Yeni alt-kateqoriya'}
            </Text>
            <Text style={styles.label}>Slug (məs. maintenance)</Text>
            <TextInput
              style={styles.input}
              value={newSlug}
              autoCapitalize="none"
              onChangeText={setNewSlug}
            />
            <View style={styles.actions}>
              <TouchableOpacity onPress={() => setNewItem(null)}>
                <Text style={styles.link}>Ləğv et</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.addButton} disabled={creating} onPress={createSlug}>
                <Text style={styles.addButtonText}>{creating ? 'Gözləyin...' : 'Davam et'}</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* Step 2 (and later "Adları dəyiş"): name it per language. */}
      <Modal visible={!!nameEditor} animationType="slide" onRequestClose={() => setNameEditor(null)}>
        <SafeAreaView style={styles.container}>
          <ScrollView contentContainerStyle={styles.form}>
            <Text style={styles.header}>{nameEditor?.slug}</Text>
            <Text style={styles.hint}>
              Hər dil üçün ayrıca ad yazın. Boş saxlasanız, həmin dildə Azərbaycanca ada keçir.
            </Text>
            {LOCALES.map(({code, label}) => (
              <CategoryNameField
                key={code}
                locale={code}
                label={label}
                initialValue={nameEditor?.names?.[code] || ''}
                onSave={value => saveName(code, value)}
              />
            ))}
            <TouchableOpacity style={styles.addButton} onPress={() => setNameEditor(null)}>
              <Text style={styles.addButtonText}>Bağla</Text>
            </TouchableOpacity>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

// One language's name field with its own Save button, so saving one
// language doesn't require re-rendering/retyping the others.
function CategoryNameField({locale, label, initialValue, onSave}) {
  const [value, setValue] = useState(initialValue);
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    setSaving(true);
    try {
      await onSave(value.trim());
    } catch {
      Alert.alert('Xəta', 'Saxlanmadı. Yenidən cəhd edin.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={styles.nameFieldRow}>
      <Text style={styles.nameFieldLabel}>{label}</Text>
      <TextInput style={styles.nameFieldInput} value={value} onChangeText={setValue} />
      <TouchableOpacity style={styles.nameFieldSave} disabled={saving} onPress={handleSave}>
        <Text style={styles.nameFieldSaveText}>{saving ? '...' : 'Saxla'}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#fff'},
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
  },
  header: {fontSize: 22, fontWeight: '700', color: '#0f1115'},
  addButton: {backgroundColor: '#0f1115', borderRadius: 8, paddingHorizontal: 14, paddingVertical: 9},
  addButtonText: {color: '#fff', fontWeight: '700', fontSize: 13},
  addSubButton: {
    alignSelf: 'flex-start',
    backgroundColor: '#0f1115',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginTop: 4,
  },
  centerBox: {flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8},
  errorText: {color: '#cc0000'},
  list: {padding: 16, gap: 12},
  card: {borderWidth: 1, borderColor: '#e7e8ec', borderRadius: 12, padding: 14, gap: 8},
  cardHeader: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'},
  cardName: {fontSize: 16, fontWeight: '700', color: '#0f1115'},
  cardSlug: {fontSize: 12, color: '#5b6270'},
  actions: {flexDirection: 'row', gap: 18, alignItems: 'center'},
  link: {color: '#1d6fe0', fontWeight: '600', fontSize: 14},
  danger: {color: '#cc0000', fontWeight: '600', fontSize: 14},
  subList: {borderTopWidth: 1, borderTopColor: '#e7e8ec', paddingTop: 10, marginTop: 4, gap: 10},
  subRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'},
  subName: {fontSize: 14, color: '#0f1115', flex: 1},
  form: {padding: 16, gap: 4, paddingBottom: 48},
  label: {fontSize: 12, fontWeight: '600', color: '#5b6270', marginTop: 12, marginBottom: 4},
  hint: {fontSize: 12, color: '#5b6270', marginBottom: 12},
  input: {
    borderWidth: 1,
    borderColor: '#e7e8ec',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: '#0f1115',
    marginBottom: 16,
  },
  nameFieldRow: {flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10},
  nameFieldLabel: {width: 32, fontSize: 12, fontWeight: '700', color: '#5b6270'},
  nameFieldInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#e7e8ec',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
  },
  nameFieldSave: {backgroundColor: '#0f1115', borderRadius: 6, paddingHorizontal: 10, paddingVertical: 8},
  nameFieldSaveText: {color: '#fff', fontWeight: '700', fontSize: 12},
});
```

- [ ] **Step 6: Run the Jest test suite for this file (TypeScript/compile check only, since this screen has no unit test of its own — it's exercised via Task 4's manual verification)**

```bash
cd mobile-admin && npx tsc --noEmit 2>&1 | grep -i blog
```
Expected: no output (no new type errors referencing blog files). This project's `.js` screen files are not strictly
typechecked (see `ProductsScreen.js`, `CargoScreen.js` — also plain `.js`), so this check mainly confirms nothing in
`App.tsx` (Task 3) breaks.

- [ ] **Step 7: Commit**

```bash
git add mobile-admin/src/blogApi.js mobile-admin/src/BlogCategoriesScreen.js mobile-admin/__tests__/blogApi.test.js
git commit -m "feat(mobile-admin): blog category/subcategory management screen

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

### Task 2: Post list screen and post editor (create, translations, publish toggle)

**Files:**
- Create: `mobile-admin/src/BlogPostsScreen.js`
- Create: `mobile-admin/src/BlogPostEditor.js`

**Interfaces:**
- Consumes: `BLOG_API_URL`, `categoryDisplayName`, `subcategoriesOf` from `./blogApi` (Task 1); `authFetch` from
  `./auth`; `LOCALES`, `DEFAULT_LOCALE` from `./locales`.
- Produces: `BlogPostsScreen` (default export) — a full-screen component with no props, rendered by `BlogScreen`
  (Task 3) when its "Məqalələr" sub-tab is active. Internally renders `BlogPostEditor` (also exported, but not
  consumed outside this file/`BlogPostsScreen`) when a post is selected or "+ Yeni məqalə" is tapped.

- [ ] **Step 1: Write `mobile-admin/src/BlogPostEditor.js`**

This is the more complex of the two files — written first since `BlogPostsScreen` renders it.

```javascript
import React, {useEffect, useState} from 'react';
import {
  View,
  Text,
  TextInput,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import {authFetch} from './auth';
import {BLOG_API_URL, categoryDisplayName, subcategoriesOf} from './blogApi';
import {LOCALES, DEFAULT_LOCALE} from './locales';

// Edits one post: category/subcategory, cover image URL, author, publish
// toggle, then one language tab's title/excerpt/Markdown body at a time.
// `post` is null for a brand new post; `categories` is the full list from
// BlogPostsScreen (already fetched there, so this component doesn't
// duplicate that request). `onSaved` is called after any successful save so
// the list can refresh; `onClose` returns to the list without necessarily
// having changed anything.
export default function BlogPostEditor({post, categories, onSaved, onClose}) {
  const isNew = !post;
  const [slug, setSlug] = useState(post?.slug || '');
  const [categoryId, setCategoryId] = useState(post?.categoryId ?? categories[0]?.id ?? null);
  const [subcategoryId, setSubcategoryId] = useState(post?.subcategoryId ?? null);
  const [coverImageUrl, setCoverImageUrl] = useState(post?.coverImageUrl || '');
  const [authorName, setAuthorName] = useState(post?.authorName || '');
  const [isPublished, setIsPublished] = useState(post?.isPublished || false);
  const [postId, setPostId] = useState(post?.id || null);
  const [saving, setSaving] = useState(false);
  const [activeLocale, setActiveLocale] = useState(DEFAULT_LOCALE);

  const selectedCategory = categories.find(c => c.id === categoryId);
  const subcategoryOptions = selectedCategory ? subcategoriesOf(selectedCategory) : [];

  // If the chosen category changes and the current subcategory doesn't
  // belong to it, clear the subcategory so the admin can't submit a
  // mismatched pairing (the backend would reject it anyway — see
  // backend/blog.go's checkCategoryPairing — but catching it client-side
  // avoids a round trip).
  useEffect(() => {
    if (subcategoryId && !subcategoryOptions.some(sc => sc.id === subcategoryId)) {
      setSubcategoryId(null);
    }
  }, [categoryId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleCreateOrSaveDetails() {
    const cleanSlug = slug.trim().toLowerCase();
    if (!/^[a-z0-9-]{3,80}$/.test(cleanSlug)) {
      Alert.alert('Xəta', 'Slug 3-80 simvol, yalnız kiçik hərf, rəqəm və tire ola bilər.');
      return;
    }
    if (!categoryId || !subcategoryId) {
      Alert.alert('Xəta', 'Kateqoriya və alt-kateqoriya seçin.');
      return;
    }
    setSaving(true);
    try {
      if (isNew) {
        const response = await authFetch(`${BLOG_API_URL}/posts`, {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            slug: cleanSlug,
            categoryId,
            subcategoryId,
            coverImageUrl,
            authorName,
          }),
        });
        if (!response.ok) {
          Alert.alert('Xəta', 'Yaradılmadı. Slug unikal olmalıdır və kateqoriya/alt-kateqoriya uyğun olmalıdır.');
          return;
        }
        const created = await response.json();
        setPostId(created.id);
        onSaved();
        Alert.alert('Yaradıldı', 'İndi dil tabından mətni yazın.');
      } else {
        const response = await authFetch(`${BLOG_API_URL}/posts/${postId}`, {
          method: 'PUT',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({categoryId, subcategoryId, coverImageUrl, authorName}),
        });
        if (!response.ok) {
          Alert.alert('Xəta', 'Saxlanmadı.');
          return;
        }
        onSaved();
      }
    } catch {
      Alert.alert('Xəta', 'Saxlanmadı. Yenidən cəhd edin.');
    } finally {
      setSaving(false);
    }
  }

  async function togglePublish() {
    if (!postId) {
      Alert.alert('Xəta', 'Əvvəlcə məqaləni yaradın.');
      return;
    }
    const next = !isPublished;
    try {
      const response = await authFetch(`${BLOG_API_URL}/posts/${postId}`, {
        method: 'PUT',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({isPublished: next}),
      });
      if (!response.ok) throw new Error('bad response');
      setIsPublished(next);
      onSaved();
    } catch {
      Alert.alert('Xəta', 'Dəyişmədi. Yenidən cəhd edin.');
    }
  }

  function confirmDelete() {
    if (!postId) {
      onClose();
      return;
    }
    Alert.alert('Sil', `"${slug}" silinsin? Bu geri qaytarıla bilməz.`, [
      {text: 'Ləğv et', style: 'cancel'},
      {
        text: 'Sil',
        style: 'destructive',
        onPress: async () => {
          const response = await authFetch(`${BLOG_API_URL}/posts/${postId}`, {method: 'DELETE'});
          if (!response.ok) {
            Alert.alert('Xəta', 'Silinmədi.');
            return;
          }
          onSaved();
          onClose();
        },
      },
    ]);
  }

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.form} keyboardShouldPersistTaps="handled">
          <View style={styles.headerRow}>
            <TouchableOpacity onPress={onClose}>
              <Text style={styles.link}>← Geri</Text>
            </TouchableOpacity>
            <Text style={styles.header}>{isNew ? 'Yeni məqalə' : slug}</Text>
            <TouchableOpacity onPress={confirmDelete}>
              <Text style={styles.danger}>Sil</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.label}>Slug *</Text>
          <TextInput
            style={[styles.input, !isNew && styles.inputDisabled]}
            value={slug}
            editable={isNew}
            autoCapitalize="none"
            onChangeText={setSlug}
          />

          <Text style={styles.label}>Kateqoriya *</Text>
          <View style={styles.chipRow}>
            {categories.map(c => (
              <TouchableOpacity
                key={c.id}
                style={[styles.chip, categoryId === c.id && styles.chipActive]}
                onPress={() => setCategoryId(c.id)}>
                <Text style={[styles.chipText, categoryId === c.id && styles.chipTextActive]}>
                  {categoryDisplayName(c)}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.label}>Alt-kateqoriya *</Text>
          <View style={styles.chipRow}>
            {subcategoryOptions.map(sc => (
              <TouchableOpacity
                key={sc.id}
                style={[styles.chip, subcategoryId === sc.id && styles.chipActive]}
                onPress={() => setSubcategoryId(sc.id)}>
                <Text style={[styles.chipText, subcategoryId === sc.id && styles.chipTextActive]}>
                  {categoryDisplayName(sc)}
                </Text>
              </TouchableOpacity>
            ))}
            {subcategoryOptions.length === 0 && (
              <Text style={styles.hint}>Əvvəlcə bu kateqoriyaya alt-kateqoriya əlavə edin.</Text>
            )}
          </View>

          <Text style={styles.label}>Üz qabığı şəklinin linki</Text>
          <TextInput
            style={styles.input}
            value={coverImageUrl}
            autoCapitalize="none"
            placeholder="https://..."
            onChangeText={setCoverImageUrl}
          />

          <Text style={styles.label}>Müəllif</Text>
          <TextInput style={styles.input} value={authorName} onChangeText={setAuthorName} />

          <TouchableOpacity style={styles.saveButton} disabled={saving} onPress={handleCreateOrSaveDetails}>
            <Text style={styles.saveButtonText}>
              {saving ? 'Gözləyin...' : isNew ? 'Yarat' : 'Məlumatları saxla'}
            </Text>
          </TouchableOpacity>

          {!isNew && (
            <TouchableOpacity
              style={[styles.publishButton, isPublished && styles.unpublishButton]}
              onPress={togglePublish}>
              <Text style={styles.publishButtonText}>
                {isPublished ? 'Qaralamaya qaytar' : 'Dərc et'}
              </Text>
            </TouchableOpacity>
          )}

          {!isNew && (
            <>
              <Text style={[styles.label, styles.sectionLabel]}>Mətn (dilə görə)</Text>
              <View style={styles.localeTabRow}>
                {LOCALES.map(({code, label}) => (
                  <TouchableOpacity
                    key={code}
                    style={[styles.localeTab, activeLocale === code && styles.localeTabActive]}
                    onPress={() => setActiveLocale(code)}>
                    <Text style={[styles.localeTabText, activeLocale === code && styles.localeTabTextActive]}>
                      {label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
              <PostTranslationEditor postId={postId} locale={activeLocale} onSaved={onSaved} />
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// One language's title/excerpt/body for a post. Loaded fresh whenever
// postId or locale changes (switching tabs re-fetches, same approach
// TranslationEditor.js uses for products).
function PostTranslationEditor({postId, locale, onSaved}) {
  const [title, setTitle] = useState('');
  const [excerpt, setExcerpt] = useState('');
  const [bodyMarkdown, setBodyMarkdown] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    authFetch(`${BLOG_API_URL}/posts/${postId}?lang=${locale}`)
      .then(response => (response.ok ? response.json() : null))
      .then(data => {
        if (cancelled) return;
        setTitle(data?.title || '');
        setExcerpt(data?.excerpt || '');
        setBodyMarkdown(data?.bodyMarkdown || '');
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [postId, locale]);

  async function handleSave() {
    setSaving(true);
    try {
      const response = await authFetch(`${BLOG_API_URL}/posts/${postId}/translations/${locale}`, {
        method: 'PUT',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({title, excerpt, bodyMarkdown}),
      });
      if (!response.ok) throw new Error('bad response');
      onSaved();
    } catch {
      Alert.alert('Xəta', 'Saxlanmadı. Yenidən cəhd edin.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <Text style={styles.hint}>Yüklənir...</Text>;
  }

  return (
    <View>
      <Text style={styles.hint}>
        {title ? 'Bu dildə mətn var.' : 'Bu dildə mətn yoxdur — məqalə bu dildə saytda görünmür.'}
      </Text>
      <Text style={styles.label}>Başlıq</Text>
      <TextInput style={styles.input} value={title} onChangeText={setTitle} />
      <Text style={styles.label}>Qısa təsvir</Text>
      <TextInput style={styles.input} value={excerpt} onChangeText={setExcerpt} />
      <Text style={styles.label}>Mətn (Markdown)</Text>
      <TextInput
        style={[styles.input, styles.bodyInput]}
        value={bodyMarkdown}
        onChangeText={setBodyMarkdown}
        multiline
        textAlignVertical="top"
      />
      <TouchableOpacity style={styles.saveButton} disabled={saving} onPress={handleSave}>
        <Text style={styles.saveButtonText}>{saving ? 'Gözləyin...' : 'Mətni saxla'}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#fff'},
  form: {padding: 16, gap: 4, paddingBottom: 48},
  headerRow: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12},
  header: {fontSize: 17, fontWeight: '700', color: '#0f1115'},
  link: {color: '#1d6fe0', fontWeight: '600', fontSize: 14},
  danger: {color: '#cc0000', fontWeight: '600', fontSize: 14},
  label: {fontSize: 12, fontWeight: '600', color: '#5b6270', marginTop: 12, marginBottom: 4},
  sectionLabel: {marginTop: 24, fontSize: 14},
  hint: {fontSize: 12, color: '#5b6270', marginBottom: 8},
  input: {
    borderWidth: 1,
    borderColor: '#e7e8ec',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: '#0f1115',
  },
  inputDisabled: {backgroundColor: '#f7f8fa', color: '#5b6270'},
  bodyInput: {minHeight: 180},
  chipRow: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  chip: {
    borderWidth: 1,
    borderColor: '#e7e8ec',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: '#fff',
  },
  chipActive: {backgroundColor: '#0f1115', borderColor: '#0f1115'},
  chipText: {fontSize: 13, color: '#0f1115', fontWeight: '600'},
  chipTextActive: {color: '#fff'},
  saveButton: {
    backgroundColor: '#0f1115',
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 16,
  },
  saveButtonText: {color: '#fff', fontWeight: '700', fontSize: 14},
  publishButton: {
    backgroundColor: '#1a7f3c',
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 10,
  },
  unpublishButton: {backgroundColor: '#fff', borderWidth: 1, borderColor: '#cc0000'},
  publishButtonText: {color: '#fff', fontWeight: '700', fontSize: 14},
  localeTabRow: {flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12},
  localeTab: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#e7e8ec',
    backgroundColor: '#fff',
  },
  localeTabActive: {backgroundColor: '#0f1115', borderColor: '#0f1115'},
  localeTabText: {fontSize: 11, fontWeight: '700', color: '#0f1115'},
  localeTabTextActive: {color: '#fff'},
});
```

Note the `publishButtonText` style's background is fixed `#1a7f3c` (green) regardless of `unpublishButton`'s
background override — `publishButtonText`'s `color: '#fff'` reads wrong against the white `unpublishButton`
background. Fix this before Step 3's build check: change `publishButtonText` to only set `fontWeight`/`fontSize`, and
set `color` inline or via a second conditional style based on `isPublished`, e.g. replace the `Text` in the "Dərc et" /
"Qaralamaya qaytar" button with:

```javascript
<Text style={[styles.publishButtonText, isPublished && styles.unpublishButtonText]}>
  {isPublished ? 'Qaralamaya qaytar' : 'Dərc et'}
</Text>
```

and add to the stylesheet:

```javascript
  publishButtonText: {color: '#fff', fontWeight: '700', fontSize: 14},
  unpublishButtonText: {color: '#cc0000'},
```

(replacing the single `publishButtonText` entry above with these two).

- [ ] **Step 2: Write `mobile-admin/src/BlogPostsScreen.js`**

```javascript
import React, {useCallback, useEffect, useState} from 'react';
import {View, Text, FlatList, StyleSheet, SafeAreaView, TouchableOpacity, Alert} from 'react-native';
import {authFetch} from './auth';
import {BLOG_API_URL, categoryDisplayName} from './blogApi';
import {LOCALES, DEFAULT_LOCALE} from './locales';
import BlogPostEditor from './BlogPostEditor';

export default function BlogPostsScreen() {
  const [posts, setPosts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [editingPost, setEditingPost] = useState(undefined); // undefined = list, null = new, object = editing

  const load = useCallback(() => {
    setError(false);
    return Promise.all([
      authFetch(`${BLOG_API_URL}/posts?lang=${DEFAULT_LOCALE}`).then(r => (r.ok ? r.json() : Promise.reject())),
      authFetch(`${BLOG_API_URL}/categories?lang=${DEFAULT_LOCALE}`).then(r => (r.ok ? r.json() : Promise.reject())),
    ])
      .then(([postsData, categoriesData]) => {
        setPosts(postsData || []);
        setCategories(categoriesData || []);
      })
      .catch(() => setError(true));
  }, []);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  function findCategoryName(categoryId, subcategoryId) {
    const category = categories.find(c => c.id === categoryId);
    if (!category) return '';
    const sub = (category.subcategories || []).find(s => s.id === subcategoryId);
    return sub ? `${categoryDisplayName(category)} / ${categoryDisplayName(sub)}` : categoryDisplayName(category);
  }

  if (editingPost !== undefined) {
    return (
      <BlogPostEditor
        post={editingPost}
        categories={categories}
        onSaved={load}
        onClose={() => setEditingPost(undefined)}
      />
    );
  }

  if (categories.length === 0 && !loading && !error) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.centerBox}>
          <Text style={styles.header}>Hələ məqalə yoxdur</Text>
          <Text style={styles.hint}>Əvvəlcə "Kateqoriyalar" bölməsindən ən azı bir kateqoriya və alt-kateqoriya yaradın.</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={styles.header}>Məqalələr</Text>
        <TouchableOpacity style={styles.addButton} onPress={() => setEditingPost(null)}>
          <Text style={styles.addButtonText}>+ Yeni məqalə</Text>
        </TouchableOpacity>
      </View>
      {loading ? (
        <View style={styles.centerBox}>
          <Text>Yüklənir...</Text>
        </View>
      ) : error ? (
        <View style={styles.centerBox}>
          <Text style={styles.errorText}>Yüklənə bilmədi.</Text>
          <TouchableOpacity onPress={load}>
            <Text style={styles.link}>Yenidən cəhd et</Text>
          </TouchableOpacity>
        </View>
      ) : posts.length === 0 ? (
        <View style={styles.centerBox}>
          <Text>Hələ məqalə yoxdur.</Text>
        </View>
      ) : (
        <FlatList
          data={posts}
          keyExtractor={item => String(item.id)}
          contentContainerStyle={styles.list}
          renderItem={({item}) => (
            <TouchableOpacity style={styles.card} onPress={() => setEditingPost(item)}>
              <View style={styles.cardTop}>
                <Text style={styles.cardTitle}>{item.title || item.slug}</Text>
                <Text style={[styles.badge, item.isPublished ? styles.badgePublished : styles.badgeDraft]}>
                  {item.isPublished ? 'Dərc olunub' : 'Qaralama'}
                </Text>
              </View>
              <Text style={styles.cardMeta}>{findCategoryName(item.categoryId, item.subcategoryId)}</Text>
              <View style={styles.dotsRow}>
                {LOCALES.map(({code}) => {
                  const present = code === DEFAULT_LOCALE ? !!item.title : (item.translatedLocales || []).includes(code);
                  return <View key={code} style={[styles.dot, present && styles.dotOn]} />;
                })}
              </View>
            </TouchableOpacity>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#fff'},
  headerRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16},
  header: {fontSize: 22, fontWeight: '700', color: '#0f1115'},
  addButton: {backgroundColor: '#0f1115', borderRadius: 8, paddingHorizontal: 14, paddingVertical: 9},
  addButtonText: {color: '#fff', fontWeight: '700', fontSize: 13},
  centerBox: {flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 24},
  errorText: {color: '#cc0000'},
  hint: {fontSize: 13, color: '#5b6270', textAlign: 'center'},
  link: {color: '#1d6fe0', fontWeight: '600', fontSize: 14},
  list: {padding: 16, gap: 12},
  card: {borderWidth: 1, borderColor: '#e7e8ec', borderRadius: 12, padding: 14, gap: 6},
  cardTop: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'},
  cardTitle: {fontSize: 15, fontWeight: '700', color: '#0f1115', flex: 1},
  cardMeta: {fontSize: 12, color: '#5b6270'},
  badge: {fontSize: 11, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10},
  badgePublished: {backgroundColor: '#e6f4ea', color: '#1a7f3c'},
  badgeDraft: {backgroundColor: '#fff4e5', color: '#a15c00'},
  dotsRow: {flexDirection: 'row', gap: 5, marginTop: 2},
  dot: {width: 7, height: 7, borderRadius: 4, backgroundColor: '#c9ccd3'},
  dotOn: {backgroundColor: '#1a7f3c'},
});
```

- [ ] **Step 3: Verify the files compile (no test server needed for a structural check)**

```bash
cd mobile-admin && node -e "require('@babel/core').transformFileSync('src/BlogPostEditor.js', {presets: ['module:@react-native/babel-preset']}); require('@babel/core').transformFileSync('src/BlogPostsScreen.js', {presets: ['module:@react-native/babel-preset']}); console.log('OK')"
```
Expected: prints `OK` with no thrown error. If `@babel/core` or the preset isn't resolvable this way in this project,
fall back to `npx jest --listTests` (which must at least collect without a syntax error) or simply proceed to Task 3's
`npx tsc --noEmit` check, which will surface any import/syntax problem once `App.tsx` references these files.

- [ ] **Step 4: Commit**

```bash
git add mobile-admin/src/BlogPostEditor.js mobile-admin/src/BlogPostsScreen.js
git commit -m "feat(mobile-admin): blog post list and editor with per-language translations

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

### Task 3: `BlogScreen` (Kateqoriyalar/Məqalələr sub-tabs) and the App-level Bloq tab

**Files:**
- Create: `mobile-admin/src/BlogScreen.js`
- Modify: `mobile-admin/App.tsx`

**Interfaces:**
- Consumes: `BlogCategoriesScreen` (Task 1), `BlogPostsScreen` (Task 2).
- Produces: `BlogScreen` (default export), rendered by `App.tsx` as the Bloq tab's content, mirroring exactly how
  `App.tsx` already renders `OrdersScreen`/`ProductsScreen`/`CargoScreen`.

- [ ] **Step 1: Write `mobile-admin/src/BlogScreen.js`**

```javascript
import React, {useState} from 'react';
import {View, Text, TouchableOpacity, StyleSheet} from 'react-native';
import BlogCategoriesScreen from './BlogCategoriesScreen';
import BlogPostsScreen from './BlogPostsScreen';

// The Bloq app-tab's own two sub-tabs. Kept as local state here (not a
// second row of App-level tabs) per this feature's design: Kateqoriyalar is
// rarely visited once set up, so it doesn't deserve permanent tab-bar space
// next to Sifarişlər/Məhsullar/Kargo/Bloq.
export default function BlogScreen() {
  const [subTab, setSubTab] = useState('posts');

  return (
    <View style={styles.container}>
      <View style={styles.subTabBar}>
        <TouchableOpacity style={styles.subTabButton} onPress={() => setSubTab('posts')}>
          <Text style={[styles.subTabLabel, subTab === 'posts' && styles.subTabLabelActive]}>Məqalələr</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.subTabButton} onPress={() => setSubTab('categories')}>
          <Text style={[styles.subTabLabel, subTab === 'categories' && styles.subTabLabelActive]}>Kateqoriyalar</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.screen}>
        {subTab === 'posts' ? <BlogPostsScreen /> : <BlogCategoriesScreen />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1},
  subTabBar: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: '#e7e8ec',
    backgroundColor: '#fff',
  },
  subTabButton: {flex: 1, paddingVertical: 12, alignItems: 'center'},
  subTabLabel: {fontSize: 13, fontWeight: '600', color: '#5b6270'},
  subTabLabelActive: {color: '#cc0000'},
  screen: {flex: 1},
});
```

- [ ] **Step 2: Wire the Bloq tab into `App.tsx`**

Open `mobile-admin/App.tsx`. Add the import alongside the existing screen imports:

```typescript
import BlogScreen from './src/BlogScreen';
```

Find the ternary chain that picks which screen to render (from this project's existing cargo-tab wiring):

```typescript
        {activeTab === 'orders' ? (
          <OrdersScreen />
        ) : activeTab === 'cargo' ? (
          <CargoScreen />
        ) : (
          <ProductsScreen />
        )}
```

Change it to add a `blog` branch:

```typescript
        {activeTab === 'orders' ? (
          <OrdersScreen />
        ) : activeTab === 'cargo' ? (
          <CargoScreen />
        ) : activeTab === 'blog' ? (
          <BlogScreen />
        ) : (
          <ProductsScreen />
        )}
```

Find the tab bar's button list (the existing `TouchableOpacity` row for Sifarişlər/Məhsullar/Kargo/Çıxış) and add a
Bloq button before the Kargo button (matching the exact `TouchableOpacity`/`Text` shape of the neighboring buttons —
read the current file first with `grep -n "setActiveTab" -B2 -A6 App.tsx` to copy the precise JSX this project uses,
since the exact prop names/styles must match the existing Sifarişlər/Məhsullar buttons):

```typescript
        <TouchableOpacity
          style={styles.tabButton}
          onPress={() => setActiveTab('blog')}>
          <Text
            style={[styles.tabLabel, activeTab === 'blog' && styles.tabLabelActive]}>
            Bloq
          </Text>
        </TouchableOpacity>
```

- [ ] **Step 3: Confirm the app still typechecks**

```bash
cd mobile-admin && npx tsc --noEmit
```
Expected: no new errors introduced by this plan (pre-existing errors elsewhere, if any, are not this plan's concern —
compare the output to a run on `main` before this plan's changes if unsure which errors are pre-existing).

- [ ] **Step 4: Run the Jest suite**

```bash
cd mobile-admin && npx jest
```
Expected: `__tests__/blogApi.test.js` and `__tests__/orderStatus.test.js` PASS; `__tests__/App.test.tsx` fails for the
same pre-existing, unrelated reason noted in this plan's Global Constraints (confirm the failure reason is unchanged
from before this plan — e.g. still the Firebase/jest-environment error, not a new error about `BlogScreen` — by
reading the failure output).

- [ ] **Step 5: Commit**

```bash
git add mobile-admin/src/BlogScreen.js mobile-admin/App.tsx
git commit -m "feat(mobile-admin): wire the Bloq tab (categories + posts sub-tabs) into the app

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

---

### Task 4: Manual verification on a Release build, and docs

**Files:**
- Modify: `/Users/frontend/workspace/me-github/myteslahubs-web/docs/mobile-admin.md`

**Interfaces:**
- Consumes: nothing new.
- Produces: nothing consumed by a later task — this is the last task of Phase 3 (and of the whole blog feature).

- [ ] **Step 1: Build and install a Release build on the test iPhone**

Per this project's established mobile-admin workflow (Debug builds lose their Metro server and crash with "not
registered" — always use Release for manual testing):

```bash
cd /Users/frontend/workspace/me-github/myteslahubs-web
./scripts/deploy.sh mobile
```

Expected: the script completes with the app installed and launched, same as every prior mobile-admin change in this
project's history.

- [ ] **Step 2: Manually verify the Bloq tab against production data**

With the app open on the phone, logged in as admin:

1. Tap the **Bloq** tab → the **Məqalələr** sub-tab is shown by default.
2. If no categories exist yet (true in production as of this plan — Phase 1/2 shipped with zero seeded categories),
   the screen shows "Hələ məqalə yoxdur" with the hint to create a category first. Tap **Kateqoriyalar**.
3. Tap **+ Kateqoriya**, type a slug (e.g. `maintenance`), tap **Davam et** — the name-editor modal opens. Type an
   Azerbaijani name (e.g. "Baxım") in the `AZ` row and tap its **Saxla**. Close the modal.
4. Expand the new category's card, tap **+ Alt-kateqoriya**, create one (e.g. `oil-filter` / "Yağ və filtr") the same
   way.
5. Switch to **Məqalələr**, tap **+ Yeni məqalə**. Fill in a slug, pick the category and subcategory chips, tap
   **Yarat**. Confirm the alert, then fill in the `AZ` tab's title/excerpt/body and tap **Mətni saxla**.
6. Tap **Dərc et**. Confirm the badge on the post list changes to "Dərc olunub".
7. In a mobile browser (or ask the person testing to check from a computer), visit `https://myteslahubs.com/blog` and
   confirm the new post appears with its category chip.
8. Back in the app, tap the post again, switch to a non-`AZ` language tab (e.g. `EN`), confirm the hint reads "Bu
   dildə mətn yoxdur", and that the post does **not** appear in `https://myteslahubs.com/en/blog`.
9. Try deleting the subcategory created in step 4 while the post from step 5 still references it — confirm the app
   shows the "Bu alt-kateqoriyada məqalələr var" alert and the subcategory is **not** deleted.
10. Delete the test post, then delete the test subcategory and category, confirming each succeeds once nothing
    references them.

- [ ] **Step 3: Update `docs/mobile-admin.md`**

Read the file's existing structure first (`grep -n "^## " docs/mobile-admin.md`) to match its section style, then add
a new section (e.g. after the Kargo/cargo-companies section if one exists, otherwise after the Products section):

```markdown
## Blog (Bloq tab)

Two sub-tabs, switched locally within the Bloq tab (not separate app-level tabs):

- **Kateqoriyalar** — create, rename (per language) and delete categories and their subcategories. A category or
  subcategory can only be renamed per language from here; deleting one that still has children (subcategories, or
  posts for a subcategory) is refused with an explanatory alert, matching the backend's `400` response.
- **Məqalələr** — list and edit posts. Creating a post asks for a unique slug, a category and one of its
  subcategories, an optional cover image URL (pasted, not uploaded from the phone), and an author name. Publishing is
  a separate toggle from saving those details. Each post's text (title, excerpt, Markdown body) is edited per language
  from tabs identical in spirit to the product translation tabs — a language with no title yet means the post is
  invisible on the site in that language.

Both screens call `https://myteslahubs.com/api/blog/*` directly (see [api.md](api.md)'s "Blog" section for the full
endpoint list) using the same admin token flow (`authFetch`) as every other admin screen.
```

- [ ] **Step 4: Final full verification**

```bash
cd mobile-admin && npx jest
cd .. && npm test
./scripts/test-backend.sh
```
Expected: the mobile Jest run shows the same pass/fail split as Task 3 Step 4 (new blog tests pass, the pre-existing
unrelated `App.test.tsx` failure is unchanged); the site's `npm test` and the backend's test suite are both unaffected
by this phase (no site or backend files changed in Phase 3) and should show the same green results as at the end of
Phase 2.

- [ ] **Step 5: Commit**

```bash
git add docs/mobile-admin.md
git commit -m "docs: document the Bloq tab (categories and posts sub-screens)

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>"
```

- [ ] **Step 6: Stop and report to the user**

This is the last plan of the three-phase blog feature (Phase 1: backend, merged and deployed; Phase 2: site, merged
and deployed; Phase 3: this plan). Do not merge to `main`, deploy, or push without the user's explicit go-ahead (this
project's standing workflow: the user says "deploy"/"yes" before any merge/deploy/push, and `./scripts/deploy.sh
mobile` specifically requires a connected iPhone, so confirm with the user that the phone is connected before running
Task 4 Step 1 if it wasn't already connected during this session). Report what was built and that the entire blog
feature (backend + site + mobile admin) is now complete pending this final merge/deploy decision.
