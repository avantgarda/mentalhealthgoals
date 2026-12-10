import { isDeepStrictEqual } from 'node:util'

export type ContentChange = {
  collection: 'pages' | 'posts' | 'workstreams' | 'people'
  match: { field: 'slug' | 'name'; value: string }
  before: Record<string, unknown>
  after: Record<string, unknown>
  generatedIds?: string[]
}
export type PartnerCreation = {
  /** A placeholder used only in reviewed partner relationship arrays. */
  reference: string
  data: {
    name: string
    url: string
    role: 'partner' | 'delivery'
    showInFooter: false
    usageNote: string
    strapline?: string
    order?: number
    logo?: string | number
    logoScale?: number
  }
}
export type PersonCreation = {
  /** Other reviewed names that must not produce a duplicate profile. */
  aliases?: string[]
  data: {
    name: string
    role: string
    organisation: string
    group: 'delivery'
    workstreams: number[]
    photo: string | number
    /** Reviewed plain text for the biography dialog. Omitted means blank. */
    bio?: string
    /** An HTTPS institutional profile, kept in the admin for reference. */
    profileUrl?: string
  }
}
/** A file the run uploads to Media before it changes any record. */
export type MediaUpload = {
  /** A placeholder used only in a reviewed media relationship. */
  reference: string
  /** The local file, relative to the plan's directory. */
  file: string
  /** The name Media serves it under: `/api/media/file/<filename>`. */
  filename: string
  alt: string
  captionText?: string
  mimeType: 'application/pdf' | 'image/jpeg' | 'image/png'
  /** The reviewed bytes: a file swapped after review is refused, and a file
   * already in Media under this name is reused only if it is these bytes. */
  filesize: number
  sha256: string
  /** The Media record, once a run has uploaded or found the file. Only a
   * resolved plan carries it. */
  id?: number
}
export type ContentPlan = {
  version: 1
  name: string
  changes: ContentChange[]
  createPartners?: PartnerCreation[]
  createPeople?: PersonCreation[]
  uploadMedia?: MediaUpload[]
}

/** Uploads go through a Vercel function, whose request limit is 4.5 MB. A
 * 4 MB file leaves room for the rest of the request. */
export const MAX_UPLOAD_BYTES = 4_000_000
const UPLOAD_KEYS = [
  'reference',
  'file',
  'filename',
  'alt',
  'mimeType',
  'filesize',
  'sha256',
  'id',
  'captionText',
]
const MEDIA_REFERENCE = /^__MEDIA_[A-Z0-9_]+__$/
/** Lowercase words joined by hyphens: Media serves it unchanged, and it reads
 * plainly in an address. */
export const UPLOAD_FILENAME = /^[a-z0-9]+(?:-[a-z0-9]+)*\.(pdf|jpg|jpeg|png)$/

/** A placeholder for a file the plan uploads, before the run resolves it. */
export const isMediaReference = (value: unknown): value is string =>
  typeof value === 'string' && value.startsWith('__MEDIA_')

/** A path that stays inside the plan's directory. */
const isPlanRelative = (path: string) =>
  path.split(/[\\/]/).every((part) => part && part !== '.' && part !== '..')

const textField = (value: unknown): value is string =>
  typeof value === 'string' && Boolean(value.trim()) && !/^__(PARTNER|MEDIA)_/.test(value)

const httpsUrl = (value: unknown): boolean => {
  if (typeof value !== 'string' || value !== value.trim()) return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password
  } catch {
    return false
  }
}

const positiveId = (id: unknown): id is number =>
  typeof id === 'number' && Number.isSafeInteger(id) && id > 0

export function personNames(person: PersonCreation): string[] {
  return [
    ...new Set(
      [person.data.name, ...(person.aliases ?? [])].flatMap((name) => {
        const bare = name.replace(/^(?:dr\.?|prof\.?|professor)\s+/i, '')
        return [
          name,
          bare,
          ...['Dr', 'Dr.', 'Prof.', 'Prof', 'Professor'].map((p) => `${p} ${bare}`),
        ]
      }),
    ),
  ]
}

export function creationImages(plan: ContentPlan): Set<string | number> {
  return new Set([
    ...(plan.createPartners ?? []).flatMap(({ data }) =>
      data.logo === undefined ? [] : [data.logo],
    ),
    ...(plan.createPeople ?? []).map(({ data }) => data.photo),
  ])
}

function validateUpload(upload: MediaUpload, filenames: Set<string>) {
  const name = typeof upload?.filename === 'string' ? upload.filename : '?'
  if (
    !upload ||
    typeof upload !== 'object' ||
    Object.keys(upload).some((key) => !UPLOAD_KEYS.includes(key)) ||
    !MEDIA_REFERENCE.test(upload.reference ?? '')
  )
    throw new Error(`Invalid media upload: ${name}`)
  if (typeof upload.file !== 'string' || !isPlanRelative(upload.file))
    throw new Error(`Upload file must be a path inside the plan's directory: ${name}`)
  if (!UPLOAD_FILENAME.test(name))
    throw new Error(
      `Upload filename must be lowercase words joined by hyphens, ending .pdf, .jpg, .jpeg or .png: ${name}`,
    )
  if (
    upload.captionText !== undefined &&
    (upload.mimeType === 'application/pdf' ||
      typeof upload.captionText !== 'string' ||
      !upload.captionText.trim())
  )
    throw new Error('Image caption must be non-empty plain text')
  if (filenames.has(name)) throw new Error(`Duplicate media upload: ${name}`)
  if (
    !{ 'application/pdf': /\.pdf$/, 'image/jpeg': /\.jpe?g$/, 'image/png': /\.png$/ }[
      upload.mimeType
    ]?.test(name)
  )
    throw new Error(`Only PDFs, JPEGs and PNGs with matching extensions are uploaded: ${name}`)
  if (typeof upload.alt !== 'string' || !upload.alt.trim())
    throw new Error(`Upload needs alt text: ${name}`)
  if (
    !Number.isSafeInteger(upload.filesize) ||
    upload.filesize <= 0 ||
    typeof upload.sha256 !== 'string' ||
    !/^[0-9a-f]{64}$/.test(upload.sha256)
  )
    throw new Error(`Upload needs the reviewed file's size and SHA-256: ${name}`)
  if (upload.filesize > MAX_UPLOAD_BYTES)
    throw new Error(
      `Upload is larger than the CMS accepts (${MAX_UPLOAD_BYTES / 1e6} MB): ${name}, ${upload.filesize} bytes`,
    )
  if (upload.id !== undefined && !(Number.isSafeInteger(upload.id) && upload.id > 0))
    throw new Error(`Invalid Media ID for upload: ${name}`)
  filenames.add(name)
}

/** Pages keep their URLs out of reach: they carry the site's navigation and the
 * bulk of inbound links. A workstream's `slug` is editable because its title and
 * its URL are expected to move together, and only ever before launch.
 */
const allowedFields: Record<ContentChange['collection'], string[]> = {
  pages: ['layout', 'hero', 'meta'],
  // Body only. A post is dated news, so its title and URL stay put; the case for
  // editing one at all is a link or a fact that has since gone wrong.
  posts: ['content', 'heroImage'],
  workstreams: [
    'slug',
    'title',
    'summary',
    'description',
    'boundaryStatement',
    'primaryFocus',
    'keyQuestions',
    'differentiators',
    'resources',
    'partners',
    'leadPartners',
  ],
  people: ['name', 'role', 'bio'],
}

export const EDITABLE_COLLECTIONS = Object.keys(allowedFields) as ContentChange['collection'][]

/** People are matched by name; everything else has a slug. */
export function matchFieldFor(collection: ContentChange['collection']): 'name' | 'slug' {
  return collection === 'people' ? 'name' : 'slug'
}

/** An address under the reserved `.invalid` TLD: it can never receive mail and
 * is never a real account, which is what makes it usable as a canary. */
export function isCanaryAddress(email: string): boolean {
  return /@[^@\s]+\.invalid$/i.test(email.trim())
}

/**
 * Which account a run may use. A preview deployment is only known to be reading
 * its own database branch if it can authenticate an account that exists there
 * and nowhere else — the temporary editor `content-preview-editor` creates. A
 * login with a real account proves nothing: it succeeds equally against
 * production, which is exactly the failure this exists to catch. On production
 * the reverse holds — a canary address has no business existing there.
 */
export function checkCanary(environment: 'preview' | 'production', email: string): void {
  const canary = isCanaryAddress(email)
  if (environment === 'preview' && !canary) {
    throw new Error(
      'Preview runs must log in as the temporary editor on the preview database branch ' +
        '(an @….invalid address from `pnpm content:editor create`). That login succeeding ' +
        'is the proof the deployment is reading its own branch and not production.',
    )
  }
  if (environment === 'production' && canary) {
    throw new Error(
      'A temporary-editor address on a production deployment means a canary account ' +
        'exists where it never should. Investigate before writing anything.',
    )
  }
}

export function validatePlan(value: unknown): ContentPlan {
  const plan = value as ContentPlan
  if (
    plan?.version !== 1 ||
    !plan.name ||
    !Array.isArray(plan.changes) ||
    (!plan.changes.length && !plan.createPeople?.length)
  ) {
    throw new Error('Invalid content plan')
  }
  const seen = new Set<string>()
  if (
    Object.keys(plan).some(
      (key) =>
        !['version', 'name', 'changes', 'createPartners', 'createPeople', 'uploadMedia'].includes(
          key,
        ),
    )
  )
    throw new Error('Unsupported content plan option')
  const partners = new Map<string, PartnerCreation>()
  const partnerNames = new Set<string>()
  if (plan.createPartners !== undefined && !Array.isArray(plan.createPartners))
    throw new Error('Invalid partner creations')
  for (const partner of plan.createPartners ?? []) {
    const data = partner?.data
    if (
      !/^__PARTNER_[A-Z0-9_]+__$/.test(partner?.reference ?? '') ||
      partners.has(partner.reference) ||
      Object.keys(partner).some((key) => !['reference', 'data'].includes(key)) ||
      !data ||
      !textField(data.name) ||
      typeof data.url !== 'string' ||
      typeof data.usageNote !== 'string' ||
      !data.usageNote.trim() ||
      (data.role !== 'partner' && data.role !== 'delivery') ||
      data.showInFooter !== false ||
      Object.keys(data).some(
        (key) =>
          ![
            'name',
            'url',
            'role',
            'showInFooter',
            'usageNote',
            'strapline',
            'order',
            'logo',
            'logoScale',
          ].includes(key),
      ) ||
      (data.strapline !== undefined && typeof data.strapline !== 'string') ||
      (data.order !== undefined && !Number.isFinite(data.order)) ||
      (data.logoScale !== undefined &&
        (data.logo === undefined ||
          !Number.isFinite(data.logoScale) ||
          data.logoScale < 0.5 ||
          data.logoScale > 2)) ||
      partnerNames.has(data.name)
    )
      throw new Error('Invalid or duplicate programme partner creation')
    const url = new URL(data.url)
    if (url.protocol !== 'https:' || url.username || url.password)
      throw new Error('Partner URL must be an HTTPS website without credentials')
    partners.set(partner.reference, partner)
    partnerNames.add(data.name)
  }
  if (plan.uploadMedia !== undefined && !Array.isArray(plan.uploadMedia))
    throw new Error('Invalid media uploads')
  const uploads = new Map<string, MediaUpload>()
  const filenames = new Set<string>()
  for (const upload of plan.uploadMedia ?? []) {
    validateUpload(upload, filenames)
    if (uploads.has(upload.reference))
      throw new Error(`Duplicate media upload reference: ${upload.reference}`)
    uploads.set(upload.reference, upload)
  }
  const usedReferences = new Set<string>()
  const checkCreationImage = (id: unknown, label: string) => {
    const upload =
      typeof id === 'string'
        ? uploads.get(id)
        : positiveId(id)
          ? [...uploads.values()].find((file) => file.id === id)
          : undefined
    if (!upload?.mimeType.startsWith('image/'))
      throw new Error(`Invalid ${label} creation: select a declared JPEG or PNG upload`)
    usedReferences.add(upload.reference)
  }
  for (const { data } of partners.values())
    if (data.logo !== undefined) checkCreationImage(data.logo, 'partner logo')

  const newPersonNames = new Set<string>()
  if (plan.createPeople !== undefined && !Array.isArray(plan.createPeople))
    throw new Error('Invalid person creations')
  for (const person of plan.createPeople ?? []) {
    const data = person?.data
    if (
      !data ||
      Object.keys(person).some((key) => !['aliases', 'data'].includes(key)) ||
      Object.keys(data).some(
        (key) =>
          ![
            'name',
            'role',
            'organisation',
            'group',
            'workstreams',
            'photo',
            'bio',
            'profileUrl',
          ].includes(key),
      ) ||
      !textField(data.name) ||
      !textField(data.role) ||
      !textField(data.organisation) ||
      (data.bio !== undefined && (!textField(data.bio) || data.bio !== data.bio.trim())) ||
      (data.profileUrl !== undefined && !httpsUrl(data.profileUrl)) ||
      data.group !== 'delivery' ||
      !Array.isArray(data.workstreams) ||
      !data.workstreams.length ||
      !data.workstreams.every(positiveId) ||
      new Set(data.workstreams).size !== data.workstreams.length ||
      (person.aliases !== undefined &&
        (!Array.isArray(person.aliases) || !person.aliases.every(textField)))
    )
      throw new Error('Invalid delivery team person creation')
    const names = new Set(personNames(person).map((name) => name.toLowerCase()))
    if ([...names].some((name) => newPersonNames.has(name)))
      throw new Error(`Duplicate person creation: ${data.name}`)
    for (const name of names) newPersonNames.add(name)
    checkCreationImage(data.photo, 'person photo')
  }
  for (const change of plan.changes) {
    const fields = allowedFields[change.collection]
    if (
      !fields ||
      !change.match?.value ||
      change.match.field !== matchFieldFor(change.collection) ||
      !change.before ||
      !change.after
    )
      throw new Error('Invalid content change')
    const keys = Object.keys(change.after)
    if (
      !keys.length ||
      !isDeepStrictEqual(keys.sort(), Object.keys(change.before).sort()) ||
      keys.some((key) => !fields.includes(key))
    )
      throw new Error('Unapproved content field')
    // New partner placeholders must be whole array entries in an actual
    // partner relationship, never a word in copy or a different relationship.
    // Upload references in changes are confined to rich-text links and image fields.
    const inspect = (
      item: unknown,
      side: 'before' | 'after',
      slot?: 'partners' | 'leadPartners' | 'media' | 'image',
      parent?: Record<string, unknown>,
    ) => {
      if (typeof item === 'string' && item.startsWith('__PARTNER_')) {
        const partner = partners.get(item)
        if (
          side !== 'after' ||
          !partner ||
          (slot !== 'partners' && slot !== 'leadPartners') ||
          (partner.data.role === 'delivery' && slot !== 'leadPartners')
        )
          throw new Error(
            'Partner reference must be declared and used in a reviewed partner relationship',
          )
        usedReferences.add(item)
      } else if (isMediaReference(item)) {
        if (side !== 'after' || !['media', 'image'].includes(slot ?? '') || !uploads.has(item))
          throw new Error(
            'Media reference must be declared and used only as the file a link picks, in after',
          )
        if ((slot === 'image') !== (uploads.get(item)!.mimeType !== 'application/pdf'))
          throw new Error('Media reference has the wrong type for its placement')
        usedReferences.add(item)
      } else if (Array.isArray(item)) {
        item.forEach((entry) =>
          inspect(entry, side, slot === 'partners' || slot === 'leadPartners' ? slot : undefined),
        )
      } else if (item && typeof item === 'object') {
        const obj = item as Record<string, unknown>
        const imageSlot = (key: string) =>
          (key === 'heroImage' && item === change[side] && change.collection === 'posts') ||
          (key === 'media' &&
            change.collection === 'pages' &&
            ((item === change[side].hero && obj.type === 'mediumImpact') ||
              obj.blockType === 'mediaBlock'))
        const linkedFile =
          obj.relationTo === 'media' && parent?.linkType === 'internal' && parent.doc === obj
        Object.entries(obj).forEach(([key, entry]) =>
          inspect(
            entry,
            side,
            key === 'partners' &&
              Array.isArray(entry) &&
              (obj.blockType === 'partnerLogos' ||
                (item === change[side] && change.collection === 'workstreams'))
              ? 'partners'
              : imageSlot(key)
                ? 'image'
                : key === 'leadPartners' &&
                    Array.isArray(entry) &&
                    item === change[side] &&
                    change.collection === 'workstreams'
                  ? 'leadPartners'
                  : key === 'value' && linkedFile
                    ? 'media'
                    : undefined,
            obj,
          ),
        )
      }
    }
    inspect(change.before, 'before')
    inspect(change.after, 'after')
    for (const relationship of ['partners', 'leadPartners']) {
      if (!(relationship in change.after)) continue
      for (const side of ['before', 'after'] as const) {
        const ids = change[side][relationship]
        if (
          !Array.isArray(ids) ||
          ids.some(
            (id) =>
              !positiveId(id) && !(side === 'after' && typeof id === 'string' && partners.has(id)),
          ) ||
          new Set(ids).size !== ids.length
        )
          throw new Error('Invalid partner relationship IDs')
      }
    }
    const collectIds = (value: unknown): string[] => {
      if (!value || typeof value !== 'object') return []
      return Object.entries(value).flatMap(([key, item]) =>
        key === 'id' && typeof item === 'string' ? [item] : collectIds(item),
      )
    }
    const beforeIds = new Set(collectIds(change.before))
    const afterIds = new Set(collectIds(change.after))
    if (
      change.generatedIds !== undefined &&
      (!Array.isArray(change.generatedIds) ||
        change.generatedIds.some(
          (id) => typeof id !== 'string' || beforeIds.has(id) || !afterIds.has(id),
        ))
    )
      throw new Error('Generated IDs must identify new rows only')
    // A change may rewrite the very field it matches on. The match value has to be
    // the baseline, so the record is found before the change and named consistently.
    const field = change.match.field
    if (field in change.before && change.before[field] !== change.match.value)
      throw new Error(`Match value must be the baseline ${field}: ${change.match.value}`)
    if (field in change.after && (typeof change.after[field] !== 'string' || !change.after[field]))
      throw new Error(`A rewritten ${field} must be a non-empty string`)

    for (const value of matchValues(change)) {
      const identity = `${change.collection}/${value}`
      if (change.collection === 'people' && newPersonNames.has(value.toLowerCase()))
        throw new Error(`A person creation also targets an existing record: ${value}`)
      if (seen.has(identity)) throw new Error(`Duplicate content target: ${identity}`)
      seen.add(identity)
    }
  }
  if ([...partners.keys()].some((reference) => !usedReferences.has(reference)))
    throw new Error('Every new partner must be referenced by a reviewed change')
  // A resolved plan carries each file's Media ID in place of its placeholder.
  for (const upload of uploads.values())
    if (upload.id === undefined && !usedReferences.has(upload.reference))
      throw new Error(
        `Every media upload must be linked from a reviewed change: ${upload.filename}`,
      )
  return plan
}

/** Resolve only placeholders in after; an absent partner or file stays
 * symbolic in a dry run. The baseline is never rewritten. A resolved upload
 * keeps its declaration, with the Media ID, for verification. */
export function resolveReferences(
  plan: ContentPlan,
  ids: Map<string, number | string>,
): ContentPlan {
  const out = structuredClone(plan)
  out.changes = out.changes.map((change) => ({
    ...change,
    after: JSON.parse(JSON.stringify(change.after), (_key, value) => ids.get(value) ?? value),
  }))
  const image = (ref: string | number) => (typeof ref === 'string' ? (ids.get(ref) ?? ref) : ref)
  for (const { data } of out.createPartners ?? [])
    if (data.logo !== undefined) data.logo = image(data.logo)
  for (const { data } of out.createPeople ?? []) data.photo = image(data.photo)
  if (out.uploadMedia)
    out.uploadMedia = out.uploadMedia.map((upload) => {
      const id = ids.get(upload.reference)
      return typeof id === 'number' ? { ...upload, id } : upload
    })
  return out
}

/** A collection that keeps drafts reports a `_status`; one that does not omits it
 * entirely. Reading that from the document rather than naming the collection means
 * a collection added to the allowlist later cannot quietly skip the check — and
 * because autosave writes drafts continuously, an unpublished latest draft is also
 * how an editor working in the admin right now is detected.
 */
export function isUnpublishedDraft(doc: Record<string, unknown>): boolean {
  return doc._status !== undefined && doc._status !== 'published'
}

/** The names a record may answer to: its baseline value, and the rewritten one
 * where the plan changes it. Looking under both keeps a re-run — and a reversal —
 * finding the same document after its slug has moved.
 */
export function matchValues(change: ContentChange): string[] {
  const field = change.match.field
  const candidates = [change.match.value, change.before[field], change.after[field]]
  return [...new Set(candidates.filter((v): v is string => typeof v === 'string' && v.length > 0))]
}

/** Two reads of one document agree, allowing only for the block IDs Payload mints
 * on every read. This is the mid-run edit detector: `updatedAt` is compared
 * separately, so anything a save would touch still trips it.
 */
export function sameDocument(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  return matchesContent(a, b, new Set())
}

export function assessChange(doc: Record<string, unknown>, change: ContentChange) {
  const pick = Object.fromEntries(Object.keys(change.after).map((key) => [key, doc[key]]))
  const generatedIds = new Set(change.generatedIds ?? [])
  if (matchesContent(pick, change.after, generatedIds)) return 'already applied'
  if (!matchesContent(pick, change.before, generatedIds)) {
    throw new Error(
      `Content differs from reviewed baseline: ${change.collection}/${change.match.value}`,
    )
  }
  return 'ready'
}

/** Payload replaces supplied IDs on newly inserted rows. Ignore only those
 * explicitly identified new-row IDs, never existing row IDs or row contents.
 *
 * One further ID carries no information: a Lexical block node's `fields.id`.
 * Where a block was seeded without one, Payload mints a fresh ObjectID on every
 * read, so it differs between any two fetches — the snapshot, the pre-write
 * check and the read-back alike. That single key is skipped inside a block's
 * `fields`; every other value in the block, and every row ID beneath it, is not.
 */
function matchesContent(
  actual: unknown,
  expected: unknown,
  generatedIds: Set<string>,
  volatileId = false,
): boolean {
  if (isDeepStrictEqual(actual, expected)) return true
  if (Array.isArray(expected)) {
    return (
      Array.isArray(actual) &&
      actual.length === expected.length &&
      expected.every((item, i) => matchesContent(actual[i], item, generatedIds))
    )
  }
  if (!actual || !expected || typeof actual !== 'object' || typeof expected !== 'object')
    return false
  const a = actual as Record<string, unknown>
  const e = expected as Record<string, unknown>
  const ignoreId = volatileId || (typeof e.id === 'string' && generatedIds.has(e.id))
  const keys = (value: Record<string, unknown>) =>
    Object.keys(value)
      .filter((k) => !(ignoreId && k === 'id'))
      .sort()
  return (
    isDeepStrictEqual(keys(a), keys(e)) &&
    keys(e).every((k) =>
      matchesContent(a[k], e[k], generatedIds, e.type === 'block' && k === 'fields'),
    )
  )
}

/** Plain-text image captions use the CMS rich-text representation. */
export function uploadCaption(text: string) {
  return {
    root: {
      type: 'root',
      version: 1,
      format: '' as const,
      indent: 0,
      direction: null,
      children: [
        {
          type: 'paragraph',
          version: 1,
          format: '',
          indent: 0,
          direction: null,
          children: [
            { type: 'text', version: 1, mode: 'normal', style: '', detail: 0, format: 0, text },
          ],
        },
      ],
    },
  }
}
