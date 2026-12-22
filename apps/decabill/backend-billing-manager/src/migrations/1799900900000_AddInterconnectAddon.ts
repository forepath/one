import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Interconnect add-on: customer networks across servers (members, point-to-point links, announced subnets, traffic
 * policy, BGP neighbors, cross-customer peerings), the change history and the IPv6 ULA prefix per tenant. Private keys
 * and pre-shared keys are never stored (public keys and `psk_enabled` / `password_set` flags only).
 */
export class AddInterconnectAddon1799900900000 implements MigrationInterface {
  name = 'AddInterconnectAddon1799900900000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_interconnect_networks" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "user_id" uuid NOT NULL,
        "name" character varying(64) NOT NULL,
        "description" character varying(500) NOT NULL DEFAULT '',
        "ipv4_cidr" character varying(43) NOT NULL,
        "ipv6_cidr" character varying(43),
        "mode" character varying(16) NOT NULL DEFAULT 'static',
        "default_transport" character varying(16) NOT NULL DEFAULT 'wireguard',
        "mtu" integer,
        "default_policy" character varying(8) NOT NULL DEFAULT 'allow',
        "asn" bigint,
        "ospf_area" character varying(15) NOT NULL DEFAULT '0.0.0.0',
        "bfd" boolean NOT NULL DEFAULT false,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_interconnect_networks" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_interconnect_networks_user" ON "billing_interconnect_networks" ("tenant_id", "user_id")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_interconnect_networks_user_name" ON "billing_interconnect_networks" ("tenant_id", "user_id", "name")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_interconnect_members" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "network_id" uuid NOT NULL,
        "kind" character varying(16) NOT NULL,
        "subscription_id" uuid,
        "item_id" uuid,
        "name" character varying(64) NOT NULL,
        "role" character varying(16) NOT NULL DEFAULT 'member',
        "ipv4_address" character varying(15) NOT NULL,
        "ipv6_address" character varying(39),
        "public_key" character varying(44),
        "endpoint_host" character varying(253),
        "listen_port" integer,
        "status" character varying(16) NOT NULL DEFAULT 'waiting',
        "sync_status" character varying(16) NOT NULL DEFAULT 'pending',
        "error" character varying(300),
        "last_synced_at" TIMESTAMP,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_interconnect_members" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_interconnect_members_network" FOREIGN KEY ("network_id")
          REFERENCES "billing_interconnect_networks"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_billing_interconnect_members_item" FOREIGN KEY ("item_id")
          REFERENCES "billing_subscription_items"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_interconnect_members_network" ON "billing_interconnect_members" ("network_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_interconnect_members_item" ON "billing_interconnect_members" ("item_id")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_interconnect_members_network_item" ON "billing_interconnect_members" ("network_id", "item_id")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_interconnect_members_network_ipv4" ON "billing_interconnect_members" ("network_id", "ipv4_address")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_interconnect_peerings" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "network_a_id" uuid NOT NULL,
        "network_b_id" uuid,
        "gateway_a_member_id" uuid,
        "gateway_b_member_id" uuid,
        "token_hash" character(64),
        "expires_at" TIMESTAMP,
        "status" character varying(16) NOT NULL DEFAULT 'pending',
        "prefixes_a" jsonb NOT NULL DEFAULT '[]',
        "prefixes_b" jsonb NOT NULL DEFAULT '[]',
        "link_id" uuid,
        "created_by_user_id" uuid NOT NULL,
        "accepted_by_user_id" uuid,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_interconnect_peerings" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_interconnect_peerings_network_a" FOREIGN KEY ("network_a_id")
          REFERENCES "billing_interconnect_networks"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_billing_interconnect_peerings_network_b" FOREIGN KEY ("network_b_id")
          REFERENCES "billing_interconnect_networks"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_billing_interconnect_peerings_gateway_a" FOREIGN KEY ("gateway_a_member_id")
          REFERENCES "billing_interconnect_members"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_billing_interconnect_peerings_gateway_b" FOREIGN KEY ("gateway_b_member_id")
          REFERENCES "billing_interconnect_members"("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_interconnect_peerings_network_a" ON "billing_interconnect_peerings" ("network_a_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_interconnect_peerings_network_b" ON "billing_interconnect_peerings" ("network_b_id")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_interconnect_peerings_token_hash" ON "billing_interconnect_peerings" ("token_hash")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_interconnect_links" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "network_id" uuid NOT NULL,
        "peering_id" uuid,
        "member_a_id" uuid NOT NULL,
        "member_b_id" uuid NOT NULL,
        "transport" character varying(16) NOT NULL,
        "underlay" character varying(8) NOT NULL DEFAULT 'public',
        "endpoint_a" character varying(253),
        "endpoint_b" character varying(253),
        "port_a" integer,
        "port_b" integer,
        "interface_name" character varying(15) NOT NULL,
        "vni" integer,
        "gre_key" bigint,
        "psk_enabled" boolean NOT NULL DEFAULT false,
        "status" character varying(16) NOT NULL DEFAULT 'pending',
        "last_handshake_at" TIMESTAMP,
        "rx_bytes" bigint NOT NULL DEFAULT 0,
        "tx_bytes" bigint NOT NULL DEFAULT 0,
        "last_collected_at" TIMESTAMP,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_interconnect_links" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_interconnect_links_network" FOREIGN KEY ("network_id")
          REFERENCES "billing_interconnect_networks"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_billing_interconnect_links_peering" FOREIGN KEY ("peering_id")
          REFERENCES "billing_interconnect_peerings"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_billing_interconnect_links_member_a" FOREIGN KEY ("member_a_id")
          REFERENCES "billing_interconnect_members"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_billing_interconnect_links_member_b" FOREIGN KEY ("member_b_id")
          REFERENCES "billing_interconnect_members"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_interconnect_links_network" ON "billing_interconnect_links" ("network_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_interconnect_links_member_a" ON "billing_interconnect_links" ("member_a_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_interconnect_links_member_b" ON "billing_interconnect_links" ("member_b_id")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_interconnect_links_pair" ON "billing_interconnect_links" ("member_a_id", "member_b_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_interconnect_subnets" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "network_id" uuid NOT NULL,
        "member_id" uuid NOT NULL,
        "cidr" character varying(43) NOT NULL,
        "metric" integer NOT NULL DEFAULT 100,
        "source" character varying(16) NOT NULL DEFAULT 'manual',
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_interconnect_subnets" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_interconnect_subnets_network" FOREIGN KEY ("network_id")
          REFERENCES "billing_interconnect_networks"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_billing_interconnect_subnets_member" FOREIGN KEY ("member_id")
          REFERENCES "billing_interconnect_members"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_interconnect_subnets_network" ON "billing_interconnect_subnets" ("network_id")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_interconnect_subnets_member_cidr" ON "billing_interconnect_subnets" ("member_id", "cidr")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_interconnect_policy_rules" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "network_id" uuid NOT NULL,
        "position" integer NOT NULL,
        "action" character varying(8) NOT NULL,
        "protocol" character varying(8) NOT NULL DEFAULT 'any',
        "port_from" integer,
        "port_to" integer,
        "source_kind" character varying(8) NOT NULL DEFAULT 'any',
        "source_ref" character varying(64),
        "destination_kind" character varying(8) NOT NULL DEFAULT 'any',
        "destination_ref" character varying(64),
        "comment" character varying(64) NOT NULL DEFAULT '',
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_interconnect_policy_rules" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_interconnect_policy_rules_network" FOREIGN KEY ("network_id")
          REFERENCES "billing_interconnect_networks"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_interconnect_policy_rules_network" ON "billing_interconnect_policy_rules" ("network_id", "position")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_interconnect_bgp_peers" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "network_id" uuid NOT NULL,
        "member_id" uuid NOT NULL,
        "peer_address" character varying(39) NOT NULL,
        "peer_asn" bigint NOT NULL,
        "password_set" boolean NOT NULL DEFAULT false,
        "bfd" boolean NOT NULL DEFAULT false,
        "description" character varying(64) NOT NULL DEFAULT '',
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_interconnect_bgp_peers" PRIMARY KEY ("id"),
        CONSTRAINT "FK_billing_interconnect_bgp_peers_network" FOREIGN KEY ("network_id")
          REFERENCES "billing_interconnect_networks"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_billing_interconnect_bgp_peers_member" FOREIGN KEY ("member_id")
          REFERENCES "billing_interconnect_members"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_interconnect_bgp_peers_network" ON "billing_interconnect_bgp_peers" ("network_id")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_billing_interconnect_bgp_peers_member_address" ON "billing_interconnect_bgp_peers" ("member_id", "peer_address")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_interconnect_changes" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "tenant_id" character varying(64) NOT NULL DEFAULT 'default',
        "network_id" uuid,
        "member_id" uuid,
        "kind" character varying(48) NOT NULL,
        "status" character varying(16) NOT NULL,
        "details" jsonb NOT NULL DEFAULT '{}',
        "nm_change_id" uuid,
        "actor_user_id" uuid,
        "as_admin" boolean NOT NULL DEFAULT false,
        "error" character varying(300),
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_interconnect_changes" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_interconnect_changes_network" ON "billing_interconnect_changes" ("network_id", "created_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_billing_interconnect_changes_member" ON "billing_interconnect_changes" ("member_id", "created_at")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing_interconnect_ula" (
        "tenant_id" character varying(64) NOT NULL,
        "prefix" character varying(43) NOT NULL,
        "created_at" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_interconnect_ula" PRIMARY KEY ("tenant_id")
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_interconnect_ula"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_interconnect_changes"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_interconnect_bgp_peers"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_interconnect_policy_rules"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_interconnect_subnets"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_interconnect_links"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_interconnect_peerings"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_interconnect_members"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_interconnect_networks"`);
  }
}
