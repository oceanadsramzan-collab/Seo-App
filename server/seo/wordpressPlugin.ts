import { strToU8, zipSync } from 'fflate';

const CONNECTOR_PHP = `<?php
/**
 * Plugin Name: ASEO Secure SEO Connector
 * Description: Narrowly scoped, authenticated REST API bridge for Autonomous SEO Employee Pro. Supports Yoast SEO, Rank Math, AIOSEO meta updates, media ALT text, revision backups, audit logs, and rollback. Zero arbitrary PHP/code execution endpoints.
 * Version: 1.0.0
 * Requires PHP: 7.4
 * Author: Autonomous SEO Employee Pro
 */

if ( ! defined( 'ABSPATH' ) ) {
    exit;
}

class ASEO_Secure_Connector {
    const NS = 'aseo/v1';
    const BACKUP_OPTION = 'aseo_connector_backups_v1';
    const LOG_OPTION = 'aseo_connector_audit_log_v1';

    public static function init() {
        add_action( 'rest_api_init', array( __CLASS__, 'register_routes' ) );
    }

    public static function register_routes() {
        register_rest_route( self::NS, '/health', array(
            'methods'             => 'GET',
            'callback'            => array( __CLASS__, 'health' ),
            'permission_callback' => array( __CLASS__, 'require_editor' ),
        ) );

        register_rest_route( self::NS, '/meta', array(
            'methods'             => 'POST',
            'callback'            => array( __CLASS__, 'update_meta' ),
            'permission_callback' => array( __CLASS__, 'require_editor' ),
        ) );

        register_rest_route( self::NS, '/media-alt', array(
            'methods'             => 'POST',
            'callback'            => array( __CLASS__, 'update_media_alt' ),
            'permission_callback' => array( __CLASS__, 'require_media_editor' ),
        ) );

        register_rest_route( self::NS, '/rollback', array(
            'methods'             => 'POST',
            'callback'            => array( __CLASS__, 'rollback' ),
            'permission_callback' => array( __CLASS__, 'require_editor' ),
        ) );

        register_rest_route( self::NS, '/audit-log', array(
            'methods'             => 'GET',
            'callback'            => array( __CLASS__, 'get_audit_log' ),
            'permission_callback' => array( __CLASS__, 'require_admin' ),
        ) );
    }

    public static function require_editor() {
        return is_user_logged_in() && ( current_user_can( 'edit_posts' ) || current_user_can( 'edit_pages' ) );
    }

    public static function require_media_editor() {
        return is_user_logged_in() && current_user_can( 'upload_files' );
    }

    public static function require_admin() {
        return is_user_logged_in() && current_user_can( 'manage_options' );
    }

    private static function append_log( $entry ) {
        $logs = get_option( self::LOG_OPTION, array() );
        if ( ! is_array( $logs ) ) {
            $logs = array();
        }
        $entry['user_id'] = get_current_user_id();
        $entry['at']      = gmdate( 'c' );
        array_unshift( $logs, $entry );
        update_option( self::LOG_OPTION, array_slice( $logs, 0, 100 ), false );
    }

    private static function detect_plugin_meta_keys( $field ) {
        $keys = array();
        if ( defined( 'WPSEO_VERSION' ) ) {
            if ( $field === 'seo_title' )        $keys[] = '_yoast_wpseo_title';
            if ( $field === 'meta_description' ) $keys[] = '_yoast_wpseo_metadesc';
            if ( $field === 'canonical' )        $keys[] = '_yoast_wpseo_canonical';
        }
        if ( defined( 'RANK_MATH_VERSION' ) ) {
            if ( $field === 'seo_title' )        $keys[] = 'rank_math_title';
            if ( $field === 'meta_description' ) $keys[] = 'rank_math_description';
            if ( $field === 'canonical' )        $keys[] = 'rank_math_canonical_url';
        }
        if ( defined( 'AIOSEO_VERSION' ) ) {
            if ( $field === 'seo_title' )        $keys[] = '_aioseo_title';
            if ( $field === 'meta_description' ) $keys[] = '_aioseo_description';
        }
        if ( $field === 'schema_json' ) {
            $keys[] = '_aseo_custom_schema_json';
        }
        return $keys;
    }

    public static function health() {
        return rest_ensure_response( array(
            'ok'        => true,
            'version'   => '1.0.0',
            'yoast'     => defined( 'WPSEO_VERSION' ),
            'rank_math' => defined( 'RANK_MATH_VERSION' ),
            'aioseo'    => defined( 'AIOSEO_VERSION' ),
            'elementor' => defined( 'ELEMENTOR_VERSION' ),
        ) );
    }

    public static function update_meta( WP_REST_Request $req ) {
        $post_id = absint( $req->get_param( 'post_id' ) );
        $field   = sanitize_key( (string) $req->get_param( 'field' ) );
        $value   = $req->get_param( 'value' );

        if ( ! $post_id || ! current_user_can( 'edit_post', $post_id ) ) {
            return new WP_Error( 'forbidden', 'You cannot edit this post.', array( 'status' => 403 ) );
        }

        $allowed_fields = array( 'seo_title', 'meta_description', 'canonical', 'schema_json' );
        if ( ! in_array( $field, $allowed_fields, true ) ) {
            return new WP_Error( 'invalid_field', 'Field is not allowed.', array( 'status' => 400 ) );
        }

        if ( $field === 'canonical' ) {
            $clean = esc_url_raw( (string) $value );
        } elseif ( $field === 'schema_json' ) {
            json_decode( (string) $value );
            if ( json_last_error() !== JSON_ERROR_NONE ) {
                return new WP_Error( 'invalid_json', 'Schema JSON is invalid.', array( 'status' => 400 ) );
            }
            $clean = wp_kses_post( (string) $value );
        } else {
            $clean = sanitize_text_field( (string) $value );
        }

        $keys = self::detect_plugin_meta_keys( $field );
        if ( empty( $keys ) ) {
            return new WP_Error( 'no_seo_plugin', 'No compatible SEO plugin meta key detected for ' . $field, array( 'status' => 422 ) );
        }

        $backups = get_option( self::BACKUP_OPTION, array() );
        if ( ! is_array( $backups ) ) {
            $backups = array();
        }
        $updated = array();
        foreach ( $keys as $key ) {
            $prev = get_post_meta( $post_id, $key, true );
            $backups[ $post_id . ':' . $key ] = $prev;
            update_post_meta( $post_id, $key, $clean );
            $updated[ $key ] = get_post_meta( $post_id, $key, true );
        }
        update_option( self::BACKUP_OPTION, $backups, false );

        self::append_log( array(
            'action'  => 'update_meta',
            'post_id' => $post_id,
            'field'   => $field,
            'keys'    => array_keys( $updated ),
        ) );

        return rest_ensure_response( array(
            'ok'      => true,
            'post_id' => $post_id,
            'field'   => $field,
            'updated' => $updated,
        ) );
    }

    public static function update_media_alt( WP_REST_Request $req ) {
        $media_id = absint( $req->get_param( 'media_id' ) );
        $alt_text = sanitize_text_field( (string) $req->get_param( 'alt_text' ) );
        if ( ! $media_id || ! current_user_can( 'edit_post', $media_id ) ) {
            return new WP_Error( 'forbidden', 'Cannot edit this media item.', array( 'status' => 403 ) );
        }
        update_post_meta( $media_id, '_wp_attachment_image_alt', $alt_text );
        self::append_log( array(
            'action'   => 'update_media_alt',
            'media_id' => $media_id,
        ) );
        return rest_ensure_response( array(
            'ok'       => true,
            'media_id' => $media_id,
            'alt_text' => get_post_meta( $media_id, '_wp_attachment_image_alt', true ),
        ) );
    }

    public static function rollback( WP_REST_Request $req ) {
        $post_id = absint( $req->get_param( 'post_id' ) );
        $field   = sanitize_key( (string) $req->get_param( 'field' ) );
        if ( ! $post_id || ! current_user_can( 'edit_post', $post_id ) ) {
            return new WP_Error( 'forbidden', 'Cannot rollback this post.', array( 'status' => 403 ) );
        }
        $backups = get_option( self::BACKUP_OPTION, array() );
        $keys    = self::detect_plugin_meta_keys( $field );
        foreach ( $keys as $key ) {
            $bkey = $post_id . ':' . $key;
            if ( is_array( $backups ) && array_key_exists( $bkey, $backups ) ) {
                update_post_meta( $post_id, $key, $backups[ $bkey ] );
            }
        }
        self::append_log( array(
            'action'  => 'rollback',
            'post_id' => $post_id,
            'field'   => $field,
        ) );
        return rest_ensure_response( array( 'ok' => true, 'post_id' => $post_id, 'field' => $field ) );
    }

    public static function get_audit_log() {
        return rest_ensure_response( array( 'logs' => get_option( self::LOG_OPTION, array() ) ) );
    }
}

ASEO_Secure_Connector::init();
`;

const README_TXT = `=== ASEO Secure SEO Connector ===
Requires at least: 5.8
Tested up to: 6.7
Requires PHP: 7.4
Stable tag: 1.0.0

Narrowly scoped REST API connector for Autonomous SEO Employee Pro.
- Supports Yoast SEO, Rank Math, and AIOSEO meta title / description / canonical updates.
- Enforces WordPress authentication & per-post capability checks (edit_post / upload_files / manage_options).
- Stores recoverable backups before updating SEO metadata.
- Maintains an admin-only audit log of the last 100 actions.
- Revoke access anytime by deleting your Application Password in Users -> Profile or deactivating this plugin.
- Contains NO arbitrary PHP execution, file manager, or remote code evaluation endpoints.

IMPORTANT: Test on a staging WordPress site before installing in production.
`;

export function buildWordPressConnectorZip(): { filename: string; bytes: Uint8Array } {
  const bytes = zipSync(
    {
      'aseo-seo-connector/aseo-seo-connector.php': strToU8(CONNECTOR_PHP),
      'aseo-seo-connector/README.txt': strToU8(README_TXT),
    },
    { level: 6 }
  );
  return { filename: 'aseo-seo-connector.zip', bytes };
}
