import { catchAsync } from '../middlewares/error.handler';
import { AuthRequest } from '../middlewares/auth.middleware';
import * as organizationModel from '../model/organization.model';
import * as tournamentModel from '../model/tournament.model';
import { rebuildTournamentStandalone } from '../model/recalc.model';
import { logAudit } from '../utils/audit';
import { notifyChange } from '../utils/live';
import { DEFAULT_RULES, parseRulesInput, resolveRules, TIEBREAKER_LIST } from '../utils/rules';

const bad = (message: string) => ({ code: 400, data: { message } });

/** Direcciones que ya usa la aplicación y no pueden ser el nombre público de una liga. */
const RESERVED_SLUGS = ['admin', 'login', 'api', 'public', 'assets', 'ligas', 'buscar', 'noticias', 'torneo', 'equipo', 'jugador', 'static', 'www'];
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,48}[a-z0-9])$/;
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const URL_RE = /^https?:\/\/\S+$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Campos de texto opcionales de la configuración pública: [llave, largo máximo, validador, mensaje] */
const TEXT_FIELDS: [string, number, RegExp | null, string][] = [
    ['about', 1000, null, 'La descripción de la liga no puede pasar de 1000 caracteres'],
    ['contact_email', 150, EMAIL_RE, 'El correo de contacto no es válido'],
    ['contact_phone', 30, /^[\d\s+()-]+$/, 'El teléfono de contacto solo admite números, espacios y + ( ) -'],
    ['facebook_url', 300, URL_RE, 'El enlace de Facebook debe empezar con http:// o https://'],
    ['instagram_url', 300, URL_RE, 'El enlace de Instagram debe empezar con http:// o https://'],
    ['website_url', 300, URL_RE, 'El sitio web debe empezar con http:// o https://'],
];

function present(org: any) {
    const c = org.config ?? {};
    return {
        id: org.id,
        name: org.name,
        slug: org.slug,
        logo_url: org.logo_url,
        primary_color: c.primary_color ?? '#1f7a4d',
        secondary_color: c.secondary_color ?? '#f5b301',
        public_enabled: c.public_enabled !== false,
        about: c.about ?? '',
        contact_email: c.contact_email ?? '',
        contact_phone: c.contact_phone ?? '',
        facebook_url: c.facebook_url ?? '',
        instagram_url: c.instagram_url ?? '',
        website_url: c.website_url ?? '',
        rules_config: c.rules && Object.keys(c.rules).length ? c.rules : null,
        rules: resolveRules(org.config, null),
        default_rules: DEFAULT_RULES,
        tiebreaker_options: TIEBREAKER_LIST,
    };
}

/** GET /organization — datos y configuración de la liga del usuario. */
export const getMine = catchAsync(async (req: AuthRequest, res) => {
    const org = await organizationModel.findById(req.user.organization_id);
    if (!org) return { code: 404, data: { message: 'Liga no encontrada' } };
    return { code: 200, data: present(org) };
});

/** PUT /organization — nombre, dirección pública, colores, datos de contacto y reglas por defecto. */
export const updateMine = catchAsync(async (req: AuthRequest, res) => {
    const organizationId = req.user.organization_id;
    const current = await organizationModel.findById(organizationId);
    if (!current) return { code: 404, data: { message: 'Liga no encontrada' } };

    const b = req.body ?? {};
    const has = (k: string) => Object.prototype.hasOwnProperty.call(b, k);
    const config = { ...current.config };

    let name = current.name;
    if (has('name')) {
        if (typeof b.name !== 'string' || b.name.trim().length < 3 || b.name.trim().length > 150) {
            return bad('El nombre de la liga debe tener entre 3 y 150 caracteres');
        }
        name = b.name.trim();
    }

    let slug: string | null = current.slug;
    if (has('slug')) {
        if (b.slug === null || b.slug === '') {
            slug = null;
        } else {
            const s = String(b.slug).trim().toLowerCase();
            if (!SLUG_RE.test(s)) {
                return bad('La dirección pública debe tener de 3 a 50 caracteres: letras minúsculas, números y guiones (sin empezar ni terminar en guion)');
            }
            if (RESERVED_SLUGS.includes(s)) return bad(`"${s}" está reservado por el sistema; elige otra dirección`);
            if (await organizationModel.slugTaken(s, organizationId)) {
                return { code: 409, data: { message: 'Esa dirección pública ya la usa otra liga' } };
            }
            slug = s;
        }
    }

    let logoUrl: string | null = current.logo_url;
    if (has('logo_url')) {
        if (b.logo_url === null || b.logo_url === '') logoUrl = null;
        else if (typeof b.logo_url !== 'string' || b.logo_url.length > 500 || !URL_RE.test(b.logo_url.trim())) {
            return bad('El logo debe ser un enlace que empiece con http:// o https:// (máx. 500 caracteres)');
        } else logoUrl = b.logo_url.trim();
    }

    for (const key of ['primary_color', 'secondary_color']) {
        if (has(key)) {
            if (typeof b[key] !== 'string' || !HEX_RE.test(b[key])) return bad('Los colores deben tener el formato #RRGGBB');
            config[key] = b[key].toLowerCase();
        }
    }

    if (has('public_enabled')) {
        if (typeof b.public_enabled !== 'boolean') return bad('public_enabled debe ser verdadero o falso');
        config.public_enabled = b.public_enabled;
    }

    for (const [key, max, re, message] of TEXT_FIELDS) {
        if (!has(key)) continue;
        const v = b[key] === null ? '' : b[key];
        if (typeof v !== 'string' || v.length > max) return bad(message);
        const trimmed = v.trim();
        if (trimmed && re && !re.test(trimmed)) return bad(message);
        if (trimmed) config[key] = trimmed;
        else delete config[key];
    }

    let rulesChanged = false;
    if (has('rules_config')) {
        const rules = parseRulesInput(b.rules_config);
        if ('error' in rules) return bad(rules.error);
        if (rules.value) config.rules = rules.value;
        else delete config.rules;
        rulesChanged = JSON.stringify(current.config.rules ?? null) !== JSON.stringify(rules.value ?? null);
    }

    await organizationModel.update(organizationId, { name, slug, logo_url: logoUrl, config });
    await logAudit(req.user, {
        action: 'organization.update',
        entityType: 'organization',
        entityId: organizationId,
        oldValues: { name: current.name, slug: current.slug, logo_url: current.logo_url, config: current.config },
        newValues: { name, slug, logo_url: logoUrl, config },
    });

    // Las reglas de la liga aplican a los torneos que no tienen las suyas: se recalculan
    if (rulesChanged) {
        for (const id of await tournamentModel.findActiveIds(organizationId)) {
            await rebuildTournamentStandalone(id);
            notifyChange({ kind: 'recalculated', organization_id: organizationId, tournament_id: id });
        }
    }

    const updated = await organizationModel.findById(organizationId);
    return { code: 200, data: present(updated) };
});
