import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * A routing rule. Incoming requests whose path starts with `pathPrefix`
 * are proxied to `upstreamUrl`.
 *
 * `ownerDeveloperId` decides who owns it:
 *   - null  → a platform/marketplace route (admin-created; any valid key can
 *             use it, or anyone if it is public).
 *   - set   → a developer's own route; only that developer's keys reach it.
 * Path prefixes are unique per owner (enforced in the service layer).
 */
@Entity('routes')
export class Route {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'uuid', nullable: true })
  ownerDeveloperId: string | null;

  /** Human-friendly label, e.g. "Weather API". */
  @Column()
  name: string;

  /** Path prefix to match, e.g. "/weather". Unique per owner. */
  @Index()
  @Column()
  pathPrefix: string;

  /** Where matched requests are forwarded, e.g. "https://api.example.com". */
  @Column()
  upstreamUrl: string;

  /**
   * If true, the matched prefix is removed before forwarding.
   * e.g. prefix "/weather" + request "/weather/today" -> upstream "/today".
   */
  @Column({ default: true })
  stripPrefix: boolean;

  /**
   * If true, requests to this route do NOT require an API key.
   */
  @Column({ default: false })
  isPublic: boolean;

  /**
   * Optional per-route override of requests-per-minute. When null, the
   * calling API key's own limit is used.
   */
  @Column({ type: 'int', nullable: true })
  rateLimitPerMinute: number | null;

  /** Disabled routes return 404. */
  @Column({ default: true })
  active: boolean;

  /**
   * Encrypted (AES-256-GCM) JSON of credentials injected into the upstream
   * request: `{ headers?: {name: value}, query?: {name: value} }`.
   * Lets the gateway hold a backend's real API key so consumers never see it.
   */
  @Column({ type: 'text', nullable: true })
  injectedCredentials: string | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
