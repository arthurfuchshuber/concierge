export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      account_card_checks: {
        Row: {
          checked_at: string | null
          environment: string
          failure_message: string | null
          status: string
          stripe_customer_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          checked_at?: string | null
          environment?: string
          failure_message?: string | null
          status?: string
          stripe_customer_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          checked_at?: string | null
          environment?: string
          failure_message?: string | null
          status?: string
          stripe_customer_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      account_companies: {
        Row: {
          answered_at: string | null
          cep: string | null
          city: string | null
          cnae_code: string | null
          cnae_description: string | null
          cnpj: string | null
          created_at: string
          email: string | null
          ibge_city_code: string | null
          is_company: boolean | null
          legal_name: string | null
          locked_fields: string[]
          municipal_registration: string | null
          neighborhood: string | null
          number: string | null
          owner_id: string
          phone: string | null
          phone_country: string | null
          receita_checked_at: string | null
          simples: string | null
          situation: string | null
          state: string | null
          street: string | null
          tax_regime: string | null
          trade_name: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          answered_at?: string | null
          cep?: string | null
          city?: string | null
          cnae_code?: string | null
          cnae_description?: string | null
          cnpj?: string | null
          created_at?: string
          email?: string | null
          ibge_city_code?: string | null
          is_company?: boolean | null
          legal_name?: string | null
          locked_fields?: string[]
          municipal_registration?: string | null
          neighborhood?: string | null
          number?: string | null
          owner_id: string
          phone?: string | null
          phone_country?: string | null
          receita_checked_at?: string | null
          simples?: string | null
          situation?: string | null
          state?: string | null
          street?: string | null
          tax_regime?: string | null
          trade_name?: string | null
          updated_at?: string
        }
        Update: {
          answered_at?: string | null
          cep?: string | null
          city?: string | null
          cnae_code?: string | null
          cnae_description?: string | null
          cnpj?: string | null
          created_at?: string
          email?: string | null
          ibge_city_code?: string | null
          is_company?: boolean | null
          legal_name?: string | null
          locked_fields?: string[]
          municipal_registration?: string | null
          neighborhood?: string | null
          number?: string | null
          owner_id?: string
          phone?: string | null
          phone_country?: string | null
          receita_checked_at?: string | null
          simples?: string | null
          situation?: string | null
          state?: string | null
          street?: string | null
          tax_regime?: string | null
          trade_name?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "account_companies_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      account_member_invites: {
        Row: {
          accepted_at: string | null
          accepted_user_id: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string | null
          owner_id: string
          role: Database["public"]["Enums"]["account_member_role"]
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          accepted_user_id?: string | null
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          owner_id: string
          role?: Database["public"]["Enums"]["account_member_role"]
          status?: string
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          accepted_user_id?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string | null
          owner_id?: string
          role?: Database["public"]["Enums"]["account_member_role"]
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      account_member_permissions: {
        Row: {
          granted: boolean
          member_user_id: string
          owner_id: string
          permission: Database["public"]["Enums"]["member_permission"]
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          granted?: boolean
          member_user_id: string
          owner_id: string
          permission: Database["public"]["Enums"]["member_permission"]
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          granted?: boolean
          member_user_id?: string
          owner_id?: string
          permission?: Database["public"]["Enums"]["member_permission"]
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      account_members: {
        Row: {
          all_properties: boolean
          created_at: string
          id: string
          invited_by: string | null
          member_user_id: string
          owner_id: string
          role: Database["public"]["Enums"]["account_member_role"]
          status: Database["public"]["Enums"]["account_member_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          all_properties?: boolean
          created_at?: string
          id?: string
          invited_by?: string | null
          member_user_id: string
          owner_id: string
          role?: Database["public"]["Enums"]["account_member_role"]
          status?: Database["public"]["Enums"]["account_member_status"]
          updated_at?: string
        }
        Update: {
          all_properties?: boolean
          created_at?: string
          id?: string
          invited_by?: string | null
          member_user_id?: string
          owner_id?: string
          role?: Database["public"]["Enums"]["account_member_role"]
          status?: Database["public"]["Enums"]["account_member_status"]
          updated_at?: string
        }
        Relationships: []
      }
      admin_invites: {
        Row: {
          accepted_at: string | null
          accepted_user_id: string | null
          created_at: string
          email: string
          id: string
          invited_by: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          accepted_user_id?: string | null
          created_at?: string
          email: string
          id?: string
          invited_by?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          accepted_user_id?: string | null
          created_at?: string
          email?: string
          id?: string
          invited_by?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      ai_agent_evaluations: {
        Row: {
          accuracy_score: number | null
          actual_agent: string | null
          actual_sources: NonNullable<Json>
          actual_tools: NonNullable<Json>
          confidence_score: number | null
          created_at: string
          evaluation_status: string
          expected_agent: string | null
          expected_behavior: string | null
          expected_sources: NonNullable<Json>
          expected_tools: NonNullable<Json>
          generated_response: string | null
          human_score: number | null
          id: string
          input_message: string
          latency_ms: number | null
          models: Json | null
          notes: string | null
          prompt_versions: Json | null
          property_id: string | null
          quality_score: number | null
          reflection_score: number | null
          regression_baseline_id: string | null
          regression_result: string | null
          run_id: string | null
          suite: string
          tenant_id: string | null
          test_case_name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accuracy_score?: number | null
          actual_agent?: string | null
          actual_sources?: NonNullable<Json>
          actual_tools?: NonNullable<Json>
          confidence_score?: number | null
          created_at?: string
          evaluation_status?: string
          expected_agent?: string | null
          expected_behavior?: string | null
          expected_sources?: NonNullable<Json>
          expected_tools?: NonNullable<Json>
          generated_response?: string | null
          human_score?: number | null
          id?: string
          input_message: string
          latency_ms?: number | null
          models?: Json | null
          notes?: string | null
          prompt_versions?: Json | null
          property_id?: string | null
          quality_score?: number | null
          reflection_score?: number | null
          regression_baseline_id?: string | null
          regression_result?: string | null
          run_id?: string | null
          suite?: string
          tenant_id?: string | null
          test_case_name: string
          updated_at?: string
        }
        Update: {
          accuracy_score?: number | null
          actual_agent?: string | null
          actual_sources?: NonNullable<Json>
          actual_tools?: NonNullable<Json>
          confidence_score?: number | null
          created_at?: string
          evaluation_status?: string
          expected_agent?: string | null
          expected_behavior?: string | null
          expected_sources?: NonNullable<Json>
          expected_tools?: NonNullable<Json>
          generated_response?: string | null
          human_score?: number | null
          id?: string
          input_message?: string
          latency_ms?: number | null
          models?: Json | null
          notes?: string | null
          prompt_versions?: Json | null
          property_id?: string | null
          quality_score?: number | null
          reflection_score?: number | null
          regression_baseline_id?: string | null
          regression_result?: string | null
          run_id?: string | null
          suite?: string
          tenant_id?: string | null
          test_case_name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_agent_evaluations_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_agent_evaluations_regression_baseline_id_fkey"
            columns: ["regression_baseline_id"]
            isOneToOne: false
            referencedRelation: "ai_agent_evaluations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_agent_learning_metrics: {
        Row: {
          agent_type: string
          created_at: string
          id: string
          metadata: NonNullable<Json>
          metric: string
          owner_id: string
          period: string
          period_start: string
          previous_value: number | null
          sample_size: number
          tenant_id: string
          trend: string
          value: number
        }
        ComputedFields: never
        Insert: {
          agent_type: string
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          metric: string
          owner_id: string
          period?: string
          period_start?: string
          previous_value?: number | null
          sample_size?: number
          tenant_id: string
          trend?: string
          value?: number
        }
        Update: {
          agent_type?: string
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          metric?: string
          owner_id?: string
          period?: string
          period_start?: string
          previous_value?: number | null
          sample_size?: number
          tenant_id?: string
          trend?: string
          value?: number
        }
        Relationships: []
      }
      ai_agent_logs: {
        Row: {
          action_approval_status: string | null
          autonomy_level: string | null
          channel_origin: string | null
          channel_reference: string | null
          confidence: number | null
          confidence_tier: string | null
          context_keys: Json | null
          conversation_id: string | null
          cost_estimate: number | null
          created_at: string
          error: string | null
          escalation_id: string | null
          escalation_triggered: boolean
          evaluation_score: number | null
          guest_context_snapshot: Json | null
          human_response_used: boolean
          id: string
          intent: Json | null
          latency_ms: number | null
          learning_created: boolean
          memories_retrieved: Json | null
          memory_confidence_score: number | null
          memory_context_used: boolean
          memory_saved: boolean
          memory_scope: string | null
          models: Json | null
          needs_human: boolean
          operational_context_snapshot: Json | null
          orchestrator_decision: Json | null
          owner_id: string | null
          plan: Json | null
          proactive_trigger: string | null
          prompt_versions: Json | null
          property_id: string | null
          reflection: Json | null
          regression_test_result: string | null
          root_cause: Json | null
          selected_agent: string | null
          source_weight: number | null
          sources: Json | null
          surface: string
          tenant_id: string | null
          tokens: Json | null
          tools_used: Json | null
          validation: Json | null
        }
        ComputedFields: never
        Insert: {
          action_approval_status?: string | null
          autonomy_level?: string | null
          channel_origin?: string | null
          channel_reference?: string | null
          confidence?: number | null
          confidence_tier?: string | null
          context_keys?: Json | null
          conversation_id?: string | null
          cost_estimate?: number | null
          created_at?: string
          error?: string | null
          escalation_id?: string | null
          escalation_triggered?: boolean
          evaluation_score?: number | null
          guest_context_snapshot?: Json | null
          human_response_used?: boolean
          id?: string
          intent?: Json | null
          latency_ms?: number | null
          learning_created?: boolean
          memories_retrieved?: Json | null
          memory_confidence_score?: number | null
          memory_context_used?: boolean
          memory_saved?: boolean
          memory_scope?: string | null
          models?: Json | null
          needs_human?: boolean
          operational_context_snapshot?: Json | null
          orchestrator_decision?: Json | null
          owner_id?: string | null
          plan?: Json | null
          proactive_trigger?: string | null
          prompt_versions?: Json | null
          property_id?: string | null
          reflection?: Json | null
          regression_test_result?: string | null
          root_cause?: Json | null
          selected_agent?: string | null
          source_weight?: number | null
          sources?: Json | null
          surface?: string
          tenant_id?: string | null
          tokens?: Json | null
          tools_used?: Json | null
          validation?: Json | null
        }
        Update: {
          action_approval_status?: string | null
          autonomy_level?: string | null
          channel_origin?: string | null
          channel_reference?: string | null
          confidence?: number | null
          confidence_tier?: string | null
          context_keys?: Json | null
          conversation_id?: string | null
          cost_estimate?: number | null
          created_at?: string
          error?: string | null
          escalation_id?: string | null
          escalation_triggered?: boolean
          evaluation_score?: number | null
          guest_context_snapshot?: Json | null
          human_response_used?: boolean
          id?: string
          intent?: Json | null
          latency_ms?: number | null
          learning_created?: boolean
          memories_retrieved?: Json | null
          memory_confidence_score?: number | null
          memory_context_used?: boolean
          memory_saved?: boolean
          memory_scope?: string | null
          models?: Json | null
          needs_human?: boolean
          operational_context_snapshot?: Json | null
          orchestrator_decision?: Json | null
          owner_id?: string | null
          plan?: Json | null
          proactive_trigger?: string | null
          prompt_versions?: Json | null
          property_id?: string | null
          reflection?: Json | null
          regression_test_result?: string | null
          root_cause?: Json | null
          selected_agent?: string | null
          source_weight?: number | null
          sources?: Json | null
          surface?: string
          tenant_id?: string | null
          tokens?: Json | null
          tools_used?: Json | null
          validation?: Json | null
        }
        Relationships: []
      }
      ai_agent_metrics: {
        Row: {
          agent_type: string
          created_at: string
          dimension: string | null
          id: string
          metadata: NonNullable<Json>
          metric_name: string
          metric_value: number
          period: string
          period_start: string
          property_id: string | null
          sample_size: number
          tenant_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_type?: string
          created_at?: string
          dimension?: string | null
          id?: string
          metadata?: NonNullable<Json>
          metric_name: string
          metric_value: number
          period?: string
          period_start?: string
          property_id?: string | null
          sample_size?: number
          tenant_id?: string | null
        }
        Update: {
          agent_type?: string
          created_at?: string
          dimension?: string | null
          id?: string
          metadata?: NonNullable<Json>
          metric_name?: string
          metric_value?: number
          period?: string
          period_start?: string
          property_id?: string | null
          sample_size?: number
          tenant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_agent_metrics_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_alerts: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          baseline_value: number | null
          created_at: string
          detail: string | null
          id: string
          kind: string
          metadata: NonNullable<Json>
          metric_value: number | null
          property_id: string | null
          severity: string
          status: string
          tenant_id: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          baseline_value?: number | null
          created_at?: string
          detail?: string | null
          id?: string
          kind: string
          metadata?: NonNullable<Json>
          metric_value?: number | null
          property_id?: string | null
          severity?: string
          status?: string
          tenant_id?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          baseline_value?: number | null
          created_at?: string
          detail?: string | null
          id?: string
          kind?: string
          metadata?: NonNullable<Json>
          metric_value?: number | null
          property_id?: string | null
          severity?: string
          status?: string
          tenant_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      ai_channel_connections: {
        Row: {
          channel_type: string
          connected_at: string | null
          created_at: string
          credentials_reference: string | null
          external_identity: string | null
          id: string
          last_error: string | null
          last_seen_at: string | null
          metadata: NonNullable<Json>
          provider: string
          status: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          channel_type: string
          connected_at?: string | null
          created_at?: string
          credentials_reference?: string | null
          external_identity?: string | null
          id?: string
          last_error?: string | null
          last_seen_at?: string | null
          metadata?: NonNullable<Json>
          provider: string
          status?: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          channel_type?: string
          connected_at?: string | null
          created_at?: string
          credentials_reference?: string | null
          external_identity?: string | null
          id?: string
          last_error?: string | null
          last_seen_at?: string | null
          metadata?: NonNullable<Json>
          provider?: string
          status?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      ai_conversation_channels: {
        Row: {
          channel_type: string
          conversation_id: string
          created_at: string
          external_reference: string | null
          external_thread_id: string | null
          id: string
          locale: string | null
          metadata: NonNullable<Json>
          property_id: string | null
          tenant_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          channel_type?: string
          conversation_id: string
          created_at?: string
          external_reference?: string | null
          external_thread_id?: string | null
          id?: string
          locale?: string | null
          metadata?: NonNullable<Json>
          property_id?: string | null
          tenant_id?: string | null
          updated_at?: string
        }
        Update: {
          channel_type?: string
          conversation_id?: string
          created_at?: string
          external_reference?: string | null
          external_thread_id?: string | null
          id?: string
          locale?: string | null
          metadata?: NonNullable<Json>
          property_id?: string | null
          tenant_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_conversation_channels_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "property_chat_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_conversation_channels_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_conversation_summaries: {
        Row: {
          conversation_id: string
          created_at: string
          language: string | null
          owner_id: string | null
          property_id: string | null
          risk: string | null
          sentiment: string | null
          summary: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          conversation_id: string
          created_at?: string
          language?: string | null
          owner_id?: string | null
          property_id?: string | null
          risk?: string | null
          sentiment?: string | null
          summary?: string | null
          updated_at?: string
        }
        Update: {
          conversation_id?: string
          created_at?: string
          language?: string | null
          owner_id?: string | null
          property_id?: string | null
          risk?: string | null
          sentiment?: string | null
          summary?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      ai_conversations: {
        Row: {
          assigned_agent: string | null
          assigned_user_id: string | null
          channel_origin: string
          created_at: string
          guest_id: string | null
          guest_name: string | null
          guest_phone: string | null
          id: string
          last_message_at: string
          legacy_conversation_id: string | null
          metadata: NonNullable<Json>
          property_id: string | null
          reservation_id: string | null
          status: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          assigned_agent?: string | null
          assigned_user_id?: string | null
          channel_origin?: string
          created_at?: string
          guest_id?: string | null
          guest_name?: string | null
          guest_phone?: string | null
          id?: string
          last_message_at?: string
          legacy_conversation_id?: string | null
          metadata?: NonNullable<Json>
          property_id?: string | null
          reservation_id?: string | null
          status?: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          assigned_agent?: string | null
          assigned_user_id?: string | null
          channel_origin?: string
          created_at?: string
          guest_id?: string | null
          guest_name?: string | null
          guest_phone?: string | null
          id?: string
          last_message_at?: string
          legacy_conversation_id?: string | null
          metadata?: NonNullable<Json>
          property_id?: string | null
          reservation_id?: string | null
          status?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_conversations_legacy_conversation_id_fkey"
            columns: ["legacy_conversation_id"]
            isOneToOne: false
            referencedRelation: "property_chat_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_conversations_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_cost_ledger: {
        Row: {
          adjustment_kind: string | null
          ai_call_id: string
          attempt_id: string
          attempt_no: number
          budget_at: string
          budget_domain: string
          cached_input_tokens: number | null
          calculated_cost_usd: number | null
          catalog_version: string | null
          conversation_id: string | null
          cost_basis: string | null
          error_code: string | null
          event: string
          http_status: number | null
          id: string
          input_tokens: number | null
          latency_ms: number | null
          message_id: string | null
          metadata: NonNullable<Json>
          missing_ids: string[]
          model_id: string
          occurred_at: string
          origin: string
          other_units: Json | null
          outcome: string | null
          output_tokens: number | null
          price_cache_read: number | null
          price_input: number | null
          price_keys: Json | null
          price_modality: string | null
          price_output: number | null
          property_id: string | null
          provider_cost_source: string | null
          provider_cost_usd: number | null
          provider_request_id: string | null
          reason: string | null
          reasoning_tokens: number | null
          recorded_by: unknown
          reservation_id: string | null
          reserved_cost_usd: number | null
          route: string
          scope: string
          seq: number
          tenant_id: string | null
          trace_id: string | null
          turn_id: string | null
          unattributed_reason: string | null
          upstream_provider: string | null
          usage_source: string | null
          wire: string
        }
        ComputedFields: never
        Insert: {
          adjustment_kind?: string | null
          ai_call_id: string
          attempt_id: string
          attempt_no: number
          budget_at: string
          budget_domain: string
          cached_input_tokens?: number | null
          calculated_cost_usd?: number | null
          catalog_version?: string | null
          conversation_id?: string | null
          cost_basis?: string | null
          error_code?: string | null
          event: string
          http_status?: number | null
          id?: string
          input_tokens?: number | null
          latency_ms?: number | null
          message_id?: string | null
          metadata?: NonNullable<Json>
          missing_ids?: string[]
          model_id: string
          occurred_at?: string
          origin: string
          other_units?: Json | null
          outcome?: string | null
          output_tokens?: number | null
          price_cache_read?: number | null
          price_input?: number | null
          price_keys?: Json | null
          price_modality?: string | null
          price_output?: number | null
          property_id?: string | null
          provider_cost_source?: string | null
          provider_cost_usd?: number | null
          provider_request_id?: string | null
          reason?: string | null
          reasoning_tokens?: number | null
          recorded_by?: unknown
          reservation_id?: string | null
          reserved_cost_usd?: number | null
          route: string
          scope: string
          seq?: never
          tenant_id?: string | null
          trace_id?: string | null
          turn_id?: string | null
          unattributed_reason?: string | null
          upstream_provider?: string | null
          usage_source?: string | null
          wire: string
        }
        Update: {
          adjustment_kind?: string | null
          ai_call_id?: string
          attempt_id?: string
          attempt_no?: number
          budget_at?: string
          budget_domain?: string
          cached_input_tokens?: number | null
          calculated_cost_usd?: number | null
          catalog_version?: string | null
          conversation_id?: string | null
          cost_basis?: string | null
          error_code?: string | null
          event?: string
          http_status?: number | null
          id?: string
          input_tokens?: number | null
          latency_ms?: number | null
          message_id?: string | null
          metadata?: NonNullable<Json>
          missing_ids?: string[]
          model_id?: string
          occurred_at?: string
          origin?: string
          other_units?: Json | null
          outcome?: string | null
          output_tokens?: number | null
          price_cache_read?: number | null
          price_input?: number | null
          price_keys?: Json | null
          price_modality?: string | null
          price_output?: number | null
          property_id?: string | null
          provider_cost_source?: string | null
          provider_cost_usd?: number | null
          provider_request_id?: string | null
          reason?: string | null
          reasoning_tokens?: number | null
          recorded_by?: unknown
          reservation_id?: string | null
          reserved_cost_usd?: number | null
          route?: string
          scope?: string
          seq?: never
          tenant_id?: string | null
          trace_id?: string | null
          turn_id?: string | null
          unattributed_reason?: string | null
          upstream_provider?: string | null
          usage_source?: string | null
          wire?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_cost_ledger_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "ai_cost_attempts"
            referencedColumns: ["attempt_id"]
          },
          {
            foreignKeyName: "ai_cost_ledger_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "ai_cost_ledger"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_global_intelligence: {
        Row: {
          category: string
          confidence: number
          created_at: string
          created_by: string | null
          evidence: NonNullable<Json>
          id: string
          impact_estimate: string | null
          impact_percentage: number | null
          insight: string
          metadata: NonNullable<Json>
          published_at: string | null
          source_conversations: number
          source_tenants: number
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          confidence?: number
          created_at?: string
          created_by?: string | null
          evidence?: NonNullable<Json>
          id?: string
          impact_estimate?: string | null
          impact_percentage?: number | null
          insight: string
          metadata?: NonNullable<Json>
          published_at?: string | null
          source_conversations?: number
          source_tenants?: number
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          category?: string
          confidence?: number
          created_at?: string
          created_by?: string | null
          evidence?: NonNullable<Json>
          id?: string
          impact_estimate?: string | null
          impact_percentage?: number | null
          insight?: string
          metadata?: NonNullable<Json>
          published_at?: string | null
          source_conversations?: number
          source_tenants?: number
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      ai_guest_memory: {
        Row: {
          created_at: string
          guest_key: string
          guest_name: string | null
          id: string
          language: string | null
          owner_id: string
          preferences: NonNullable<Json>
          property_id: string | null
          summary: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          guest_key: string
          guest_name?: string | null
          id?: string
          language?: string | null
          owner_id: string
          preferences?: NonNullable<Json>
          property_id?: string | null
          summary?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          guest_key?: string
          guest_name?: string | null
          id?: string
          language?: string | null
          owner_id?: string
          preferences?: NonNullable<Json>
          property_id?: string | null
          summary?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_guest_memory_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_host_corrections: {
        Row: {
          ai_content: string
          conversation_id: string
          created_at: string
          escalation_id: string | null
          guest_context: string | null
          id: string
          kind: string
          lesson: string | null
          owner_id: string
          processed_at: string | null
          property_id: string
          replacement_content: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          ai_content: string
          conversation_id: string
          created_at?: string
          escalation_id?: string | null
          guest_context?: string | null
          id?: string
          kind: string
          lesson?: string | null
          owner_id: string
          processed_at?: string | null
          property_id: string
          replacement_content?: string | null
          status?: string
        }
        Update: {
          ai_content?: string
          conversation_id?: string
          created_at?: string
          escalation_id?: string | null
          guest_context?: string | null
          id?: string
          kind?: string
          lesson?: string | null
          owner_id?: string
          processed_at?: string | null
          property_id?: string
          replacement_content?: string | null
          status?: string
        }
        Relationships: []
      }
      ai_human_escalations: {
        Row: {
          agent_type: string
          applied_to_guest: boolean
          confidence_score: number | null
          context_snapshot: NonNullable<Json>
          conversation_id: string | null
          created_at: string
          guest_key: string | null
          guest_name: string | null
          human_response: string | null
          human_user_id: string | null
          id: string
          owner_id: string
          property_id: string | null
          question_to_human: string
          reason: string
          resolved_at: string | null
          status: string
          tenant_id: string | null
          trigger: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_type?: string
          applied_to_guest?: boolean
          confidence_score?: number | null
          context_snapshot?: NonNullable<Json>
          conversation_id?: string | null
          created_at?: string
          guest_key?: string | null
          guest_name?: string | null
          human_response?: string | null
          human_user_id?: string | null
          id?: string
          owner_id: string
          property_id?: string | null
          question_to_human: string
          reason: string
          resolved_at?: string | null
          status?: string
          tenant_id?: string | null
          trigger?: string
          updated_at?: string
        }
        Update: {
          agent_type?: string
          applied_to_guest?: boolean
          confidence_score?: number | null
          context_snapshot?: NonNullable<Json>
          conversation_id?: string | null
          created_at?: string
          guest_key?: string | null
          guest_name?: string | null
          human_response?: string | null
          human_user_id?: string | null
          id?: string
          owner_id?: string
          property_id?: string | null
          question_to_human?: string
          reason?: string
          resolved_at?: string | null
          status?: string
          tenant_id?: string | null
          trigger?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_human_escalations_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_kb_chunks: {
        Row: {
          audience: string
          confidence: number
          content: string
          content_hash: string | null
          created_at: string
          embedding: string | null
          id: string
          owner_id: string
          property_id: string | null
          source: string
          source_id: string | null
          tenant_id: string | null
          title: string | null
          tsv: unknown
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          audience?: string
          confidence?: number
          content: string
          content_hash?: string | null
          created_at?: string
          embedding?: string | null
          id?: string
          owner_id: string
          property_id?: string | null
          source: string
          source_id?: string | null
          tenant_id?: string | null
          title?: string | null
          tsv?: never
          updated_at?: string
        }
        Update: {
          audience?: string
          confidence?: number
          content?: string
          content_hash?: string | null
          created_at?: string
          embedding?: string | null
          id?: string
          owner_id?: string
          property_id?: string | null
          source?: string
          source_id?: string | null
          tenant_id?: string | null
          title?: string | null
          tsv?: never
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_kb_chunks_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_knowledge_gaps: {
        Row: {
          avg_confidence: number | null
          created_at: string
          escalation_count: number
          first_seen_at: string
          id: string
          last_seen_at: string
          metadata: NonNullable<Json>
          normalized_key: string
          occurrences: number
          owner_id: string
          property_id: string | null
          resolved_at: string | null
          sample_questions: NonNullable<Json>
          status: string
          tenant_id: string
          topic: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avg_confidence?: number | null
          created_at?: string
          escalation_count?: number
          first_seen_at?: string
          id?: string
          last_seen_at?: string
          metadata?: NonNullable<Json>
          normalized_key: string
          occurrences?: number
          owner_id: string
          property_id?: string | null
          resolved_at?: string | null
          sample_questions?: NonNullable<Json>
          status?: string
          tenant_id: string
          topic: string
          updated_at?: string
        }
        Update: {
          avg_confidence?: number | null
          created_at?: string
          escalation_count?: number
          first_seen_at?: string
          id?: string
          last_seen_at?: string
          metadata?: NonNullable<Json>
          normalized_key?: string
          occurrences?: number
          owner_id?: string
          property_id?: string | null
          resolved_at?: string | null
          sample_questions?: NonNullable<Json>
          status?: string
          tenant_id?: string
          topic?: string
          updated_at?: string
        }
        Relationships: []
      }
      ai_learning_candidates: {
        Row: {
          agent_type: string | null
          application_history: NonNullable<Json>
          applied_at: string | null
          applied_memory_id: string | null
          approval_history: NonNullable<Json>
          approval_status: string
          approved_scope: string | null
          category: string | null
          confidence: number
          created_at: string
          dedupe_key: string | null
          estimated_impact: string | null
          event_origin: string | null
          extracted_information: string | null
          id: string
          learning_type: string
          memory_kind: string
          owner_id: string
          promoted_global_id: string | null
          property_id: string | null
          proposed_memory: string
          rationale: string | null
          recommended_scope: string
          reviewed_at: string | null
          reviewed_by: string | null
          source_conversation_id: string | null
          source_escalation_id: string | null
          suggested_scope: string | null
          tenant_id: string | null
          tenant_origin: string | null
          title: string | null
          ttl_days: number | null
          updated_at: string
          validation: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          agent_type?: string | null
          application_history?: NonNullable<Json>
          applied_at?: string | null
          applied_memory_id?: string | null
          approval_history?: NonNullable<Json>
          approval_status?: string
          approved_scope?: string | null
          category?: string | null
          confidence?: number
          created_at?: string
          dedupe_key?: string | null
          estimated_impact?: string | null
          event_origin?: string | null
          extracted_information?: string | null
          id?: string
          learning_type?: string
          memory_kind?: string
          owner_id: string
          promoted_global_id?: string | null
          property_id?: string | null
          proposed_memory: string
          rationale?: string | null
          recommended_scope?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          source_conversation_id?: string | null
          source_escalation_id?: string | null
          suggested_scope?: string | null
          tenant_id?: string | null
          tenant_origin?: string | null
          title?: string | null
          ttl_days?: number | null
          updated_at?: string
          validation?: NonNullable<Json>
        }
        Update: {
          agent_type?: string | null
          application_history?: NonNullable<Json>
          applied_at?: string | null
          applied_memory_id?: string | null
          approval_history?: NonNullable<Json>
          approval_status?: string
          approved_scope?: string | null
          category?: string | null
          confidence?: number
          created_at?: string
          dedupe_key?: string | null
          estimated_impact?: string | null
          event_origin?: string | null
          extracted_information?: string | null
          id?: string
          learning_type?: string
          memory_kind?: string
          owner_id?: string
          promoted_global_id?: string | null
          property_id?: string | null
          proposed_memory?: string
          rationale?: string | null
          recommended_scope?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          source_conversation_id?: string | null
          source_escalation_id?: string | null
          suggested_scope?: string | null
          tenant_id?: string | null
          tenant_origin?: string | null
          title?: string | null
          ttl_days?: number | null
          updated_at?: string
          validation?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "ai_learning_candidates_promoted_global_id_fkey"
            columns: ["promoted_global_id"]
            isOneToOne: false
            referencedRelation: "ai_global_intelligence"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_learning_candidates_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_learning_candidates_source_escalation_id_fkey"
            columns: ["source_escalation_id"]
            isOneToOne: false
            referencedRelation: "ai_human_escalations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_learning_impact_logs: {
        Row: {
          created_at: string
          id: string
          improvement_percentage: number | null
          learning_id: string | null
          measured_at: string
          metadata: NonNullable<Json>
          metric: string
          metric_after: number | null
          metric_before: number | null
          owner_id: string
          sample_after: number
          sample_before: number
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          improvement_percentage?: number | null
          learning_id?: string | null
          measured_at?: string
          metadata?: NonNullable<Json>
          metric: string
          metric_after?: number | null
          metric_before?: number | null
          owner_id: string
          sample_after?: number
          sample_before?: number
          tenant_id: string
        }
        Update: {
          created_at?: string
          id?: string
          improvement_percentage?: number | null
          learning_id?: string | null
          measured_at?: string
          metadata?: NonNullable<Json>
          metric?: string
          metric_after?: number | null
          metric_before?: number | null
          owner_id?: string
          sample_after?: number
          sample_before?: number
          tenant_id?: string
        }
        Relationships: []
      }
      ai_memories: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          author: string | null
          category: string | null
          confidence: number
          content: string
          content_hash: string | null
          created_at: string
          embedding: string | null
          expires_at: string | null
          failure_count: number
          guest_name: string | null
          id: string
          importance: number
          kind: string
          last_seen_at: string
          last_used_at: string | null
          memory_usage_count: number
          metadata: NonNullable<Json>
          occurrences: number
          owner_id: string
          property_id: string | null
          scope: string
          source: string
          source_ref: string | null
          subject_key: string | null
          success_count: number
          tenant_id: string | null
          title: string | null
          tsv: unknown
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          author?: string | null
          category?: string | null
          confidence?: number
          content: string
          content_hash?: string | null
          created_at?: string
          embedding?: string | null
          expires_at?: string | null
          failure_count?: number
          guest_name?: string | null
          id?: string
          importance?: number
          kind?: string
          last_seen_at?: string
          last_used_at?: string | null
          memory_usage_count?: number
          metadata?: NonNullable<Json>
          occurrences?: number
          owner_id: string
          property_id?: string | null
          scope?: string
          source?: string
          source_ref?: string | null
          subject_key?: string | null
          success_count?: number
          tenant_id?: string | null
          title?: string | null
          tsv?: never
          updated_at?: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          author?: string | null
          category?: string | null
          confidence?: number
          content?: string
          content_hash?: string | null
          created_at?: string
          embedding?: string | null
          expires_at?: string | null
          failure_count?: number
          guest_name?: string | null
          id?: string
          importance?: number
          kind?: string
          last_seen_at?: string
          last_used_at?: string | null
          memory_usage_count?: number
          metadata?: NonNullable<Json>
          occurrences?: number
          owner_id?: string
          property_id?: string | null
          scope?: string
          source?: string
          source_ref?: string | null
          subject_key?: string | null
          success_count?: number
          tenant_id?: string | null
          title?: string | null
          tsv?: never
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_memories_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_messages: {
        Row: {
          agent_key: string | null
          channel_origin: string
          confidence: number | null
          conversation_id: string
          cost_usd: number | null
          created_at: string
          delivery_status: string | null
          external_id: string | null
          id: string
          message_content: string
          metadata: NonNullable<Json>
          property_id: string | null
          sender_type: string
          tenant_id: string
          tokens_in: number | null
          tokens_out: number | null
        }
        ComputedFields: never
        Insert: {
          agent_key?: string | null
          channel_origin?: string
          confidence?: number | null
          conversation_id: string
          cost_usd?: number | null
          created_at?: string
          delivery_status?: string | null
          external_id?: string | null
          id?: string
          message_content: string
          metadata?: NonNullable<Json>
          property_id?: string | null
          sender_type: string
          tenant_id: string
          tokens_in?: number | null
          tokens_out?: number | null
        }
        Update: {
          agent_key?: string | null
          channel_origin?: string
          confidence?: number | null
          conversation_id?: string
          cost_usd?: number | null
          created_at?: string
          delivery_status?: string | null
          external_id?: string | null
          id?: string
          message_content?: string
          metadata?: NonNullable<Json>
          property_id?: string | null
          sender_type?: string
          tenant_id?: string
          tokens_in?: number | null
          tokens_out?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "ai_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_operational_memory: {
        Row: {
          category: string
          conversation_id: string | null
          created_at: string
          guest_key: string | null
          guest_name: string | null
          id: string
          metadata: NonNullable<Json>
          owner_id: string
          property_id: string | null
          provider_id: string | null
          provider_name: string | null
          recurrence_count: number
          request: string
          resolution: string | null
          resolution_minutes: number | null
          resolved_at: string | null
          satisfaction: string | null
          status: string
          tenant_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          conversation_id?: string | null
          created_at?: string
          guest_key?: string | null
          guest_name?: string | null
          id?: string
          metadata?: NonNullable<Json>
          owner_id: string
          property_id?: string | null
          provider_id?: string | null
          provider_name?: string | null
          recurrence_count?: number
          request: string
          resolution?: string | null
          resolution_minutes?: number | null
          resolved_at?: string | null
          satisfaction?: string | null
          status?: string
          tenant_id?: string | null
          updated_at?: string
        }
        Update: {
          category?: string
          conversation_id?: string | null
          created_at?: string
          guest_key?: string | null
          guest_name?: string | null
          id?: string
          metadata?: NonNullable<Json>
          owner_id?: string
          property_id?: string | null
          provider_id?: string | null
          provider_name?: string | null
          recurrence_count?: number
          request?: string
          resolution?: string | null
          resolution_minutes?: number | null
          resolved_at?: string | null
          satisfaction?: string | null
          status?: string
          tenant_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_operational_memory_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_precedents: {
        Row: {
          conduct: string
          confidence: number
          created_at: string
          embedding: string | null
          example_guest: string | null
          example_reply: string | null
          failure_count: number
          id: string
          last_used_at: string | null
          owner_id: string | null
          phases: string[]
          property_id: string | null
          retired_at: string | null
          retired_reason: string | null
          scope: string
          situation: string
          source: string
          source_ref: string | null
          status: string
          success_count: number
          superseded_by: string | null
          topic: string | null
          updated_at: string
          used_count: number
          why: string | null
        }
        ComputedFields: never
        Insert: {
          conduct: string
          confidence?: number
          created_at?: string
          embedding?: string | null
          example_guest?: string | null
          example_reply?: string | null
          failure_count?: number
          id?: string
          last_used_at?: string | null
          owner_id?: string | null
          phases?: string[]
          property_id?: string | null
          retired_at?: string | null
          retired_reason?: string | null
          scope?: string
          situation: string
          source?: string
          source_ref?: string | null
          status?: string
          success_count?: number
          superseded_by?: string | null
          topic?: string | null
          updated_at?: string
          used_count?: number
          why?: string | null
        }
        Update: {
          conduct?: string
          confidence?: number
          created_at?: string
          embedding?: string | null
          example_guest?: string | null
          example_reply?: string | null
          failure_count?: number
          id?: string
          last_used_at?: string | null
          owner_id?: string | null
          phases?: string[]
          property_id?: string | null
          retired_at?: string | null
          retired_reason?: string | null
          scope?: string
          situation?: string
          source?: string
          source_ref?: string | null
          status?: string
          success_count?: number
          superseded_by?: string | null
          topic?: string | null
          updated_at?: string
          used_count?: number
          why?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_precedents_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_price_versions: {
        Row: {
          basis: string
          catalog_version: string
          created_at: string
          currency: string
          modality: string
          model_id: string
          note: string | null
          origin: string
          price: number
          rate_category: string
          revision: number
          route: string
          source_checked_at: string
          source_url: string
          supersedes_key: string | null
          unit: string
          upstream_model_id: string
          upstream_provider: string
          valid_from: string
          valid_to: string | null
          version_key: string
        }
        ComputedFields: never
        Insert: {
          basis?: string
          catalog_version: string
          created_at?: string
          currency?: string
          modality: string
          model_id: string
          note?: string | null
          origin: string
          price: number
          rate_category: string
          revision?: number
          route: string
          source_checked_at: string
          source_url: string
          supersedes_key?: string | null
          unit?: string
          upstream_model_id: string
          upstream_provider: string
          valid_from: string
          valid_to?: string | null
          version_key: string
        }
        Update: {
          basis?: string
          catalog_version?: string
          created_at?: string
          currency?: string
          modality?: string
          model_id?: string
          note?: string | null
          origin?: string
          price?: number
          rate_category?: string
          revision?: number
          route?: string
          source_checked_at?: string
          source_url?: string
          supersedes_key?: string | null
          unit?: string
          upstream_model_id?: string
          upstream_provider?: string
          valid_from?: string
          valid_to?: string | null
          version_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_price_versions_supersedes_key_fkey"
            columns: ["supersedes_key"]
            isOneToOne: false
            referencedRelation: "ai_price_versions"
            referencedColumns: ["version_key"]
          },
        ]
      }
      ai_proactive_actions: {
        Row: {
          action_payload: NonNullable<Json>
          approval_status: string
          approved_at: string | null
          approved_by: string | null
          autonomy_level: string
          conversation_id: string | null
          created_at: string
          dedupe_key: string | null
          error: string | null
          executed_action: string | null
          executed_at: string | null
          guest_id: string | null
          guest_name: string | null
          id: string
          owner_id: string | null
          property_id: string | null
          recommended_action: string
          reservation_id: string | null
          rule_key: string
          scheduled_for: string | null
          status: string
          tenant_id: string | null
          trigger_event: string
          trigger_payload: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          action_payload?: NonNullable<Json>
          approval_status?: string
          approved_at?: string | null
          approved_by?: string | null
          autonomy_level?: string
          conversation_id?: string | null
          created_at?: string
          dedupe_key?: string | null
          error?: string | null
          executed_action?: string | null
          executed_at?: string | null
          guest_id?: string | null
          guest_name?: string | null
          id?: string
          owner_id?: string | null
          property_id?: string | null
          recommended_action: string
          reservation_id?: string | null
          rule_key: string
          scheduled_for?: string | null
          status?: string
          tenant_id?: string | null
          trigger_event: string
          trigger_payload?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          action_payload?: NonNullable<Json>
          approval_status?: string
          approved_at?: string | null
          approved_by?: string | null
          autonomy_level?: string
          conversation_id?: string | null
          created_at?: string
          dedupe_key?: string | null
          error?: string | null
          executed_action?: string | null
          executed_at?: string | null
          guest_id?: string | null
          guest_name?: string | null
          id?: string
          owner_id?: string | null
          property_id?: string | null
          recommended_action?: string
          reservation_id?: string | null
          rule_key?: string
          scheduled_for?: string | null
          status?: string
          tenant_id?: string | null
          trigger_event?: string
          trigger_payload?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_proactive_actions_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "property_chat_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_proactive_actions_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_proactive_actions_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "property_reservations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_prompt_change_candidates: {
        Row: {
          confidence: number
          created_at: string
          current_prompt: string | null
          evidence: NonNullable<Json>
          expected_impact: string | null
          id: string
          owner_id: string
          prompt_key: string
          prompt_version: string | null
          reason: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          sample_size: number
          status: string
          suggestion: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          confidence?: number
          created_at?: string
          current_prompt?: string | null
          evidence?: NonNullable<Json>
          expected_impact?: string | null
          id?: string
          owner_id: string
          prompt_key: string
          prompt_version?: string | null
          reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          sample_size?: number
          status?: string
          suggestion: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          confidence?: number
          created_at?: string
          current_prompt?: string | null
          evidence?: NonNullable<Json>
          expected_impact?: string | null
          id?: string
          owner_id?: string
          prompt_key?: string
          prompt_version?: string | null
          reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          sample_size?: number
          status?: string
          suggestion?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      ai_property_playbooks: {
        Row: {
          avoid: string[]
          confidence: number
          corrections: number
          created_at: string
          id: string
          owner_id: string
          property_id: string
          situation: string | null
          sources: NonNullable<Json>
          status: string
          steps: string[]
          title: string
          topic: string
          triggers: string[]
          updated_at: string
          uses: number
          version: number
        }
        ComputedFields: never
        Insert: {
          avoid?: string[]
          confidence?: number
          corrections?: number
          created_at?: string
          id?: string
          owner_id: string
          property_id: string
          situation?: string | null
          sources?: NonNullable<Json>
          status?: string
          steps?: string[]
          title: string
          topic: string
          triggers?: string[]
          updated_at?: string
          uses?: number
          version?: number
        }
        Update: {
          avoid?: string[]
          confidence?: number
          corrections?: number
          created_at?: string
          id?: string
          owner_id?: string
          property_id?: string
          situation?: string | null
          sources?: NonNullable<Json>
          status?: string
          steps?: string[]
          title?: string
          topic?: string
          triggers?: string[]
          updated_at?: string
          uses?: number
          version?: number
        }
        Relationships: []
      }
      ai_system_docs: {
        Row: {
          audience: string[]
          content: string
          content_hash: string
          doc_key: string
          embedding: string | null
          id: string
          kind: string
          source_path: string | null
          title: string
          tsv: unknown
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          audience?: string[]
          content: string
          content_hash: string
          doc_key: string
          embedding?: string | null
          id?: string
          kind?: string
          source_path?: string | null
          title: string
          tsv?: never
          updated_at?: string
        }
        Update: {
          audience?: string[]
          content?: string
          content_hash?: string
          doc_key?: string
          embedding?: string | null
          id?: string
          kind?: string
          source_path?: string | null
          title?: string
          tsv?: never
          updated_at?: string
        }
        Relationships: []
      }
      ai_system_events: {
        Row: {
          action: string | null
          actor_id: string | null
          actor_name: string | null
          actor_role: string | null
          actor_type: string
          channel: string | null
          conversation_id: string | null
          correlation_id: string | null
          created_at: string
          description: string | null
          entity_id: string | null
          entity_type: string | null
          event_category: string
          event_type: string
          id: string
          ip_reference: string | null
          metadata: NonNullable<Json>
          organization_id: string | null
          permission_snapshot: NonNullable<Json>
          property_id: string | null
          reason: string | null
          result: string | null
          severity: string
          source: string
          tenant_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action?: string | null
          actor_id?: string | null
          actor_name?: string | null
          actor_role?: string | null
          actor_type?: string
          channel?: string | null
          conversation_id?: string | null
          correlation_id?: string | null
          created_at?: string
          description?: string | null
          entity_id?: string | null
          entity_type?: string | null
          event_category: string
          event_type: string
          id?: string
          ip_reference?: string | null
          metadata?: NonNullable<Json>
          organization_id?: string | null
          permission_snapshot?: NonNullable<Json>
          property_id?: string | null
          reason?: string | null
          result?: string | null
          severity?: string
          source?: string
          tenant_id?: string | null
          user_id?: string | null
        }
        Update: {
          action?: string | null
          actor_id?: string | null
          actor_name?: string | null
          actor_role?: string | null
          actor_type?: string
          channel?: string | null
          conversation_id?: string | null
          correlation_id?: string | null
          created_at?: string
          description?: string | null
          entity_id?: string | null
          entity_type?: string | null
          event_category?: string
          event_type?: string
          id?: string
          ip_reference?: string | null
          metadata?: NonNullable<Json>
          organization_id?: string | null
          permission_snapshot?: NonNullable<Json>
          property_id?: string | null
          reason?: string | null
          result?: string | null
          severity?: string
          source?: string
          tenant_id?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      ai_tenant_knowledge: {
        Row: {
          applied_memory_id: string | null
          author_id: string | null
          author_name: string | null
          category: string
          content: string
          created_at: string
          id: string
          knowledge_scope: string
          metadata: NonNullable<Json>
          owner_id: string
          priority: number
          property_id: string | null
          source: string
          source_learning_id: string | null
          status: string
          tenant_id: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          applied_memory_id?: string | null
          author_id?: string | null
          author_name?: string | null
          category?: string
          content: string
          created_at?: string
          id?: string
          knowledge_scope?: string
          metadata?: NonNullable<Json>
          owner_id: string
          priority?: number
          property_id?: string | null
          source?: string
          source_learning_id?: string | null
          status?: string
          tenant_id: string
          title: string
          updated_at?: string
        }
        Update: {
          applied_memory_id?: string | null
          author_id?: string | null
          author_name?: string | null
          category?: string
          content?: string
          created_at?: string
          id?: string
          knowledge_scope?: string
          metadata?: NonNullable<Json>
          owner_id?: string
          priority?: number
          property_id?: string | null
          source?: string
          source_learning_id?: string | null
          status?: string
          tenant_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_tenant_knowledge_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_usage_events: {
        Row: {
          conversation_id: string | null
          cost_usd: number
          created_at: string
          id: string
          model: string
          owner_id: string | null
          property_id: string | null
          surface: string | null
          task: string
          tokens_in: number
          tokens_out: number
        }
        ComputedFields: never
        Insert: {
          conversation_id?: string | null
          cost_usd?: number
          created_at?: string
          id?: string
          model: string
          owner_id?: string | null
          property_id?: string | null
          surface?: string | null
          task: string
          tokens_in?: number
          tokens_out?: number
        }
        Update: {
          conversation_id?: string | null
          cost_usd?: number
          created_at?: string
          id?: string
          model?: string
          owner_id?: string | null
          property_id?: string | null
          surface?: string | null
          task?: string
          tokens_in?: number
          tokens_out?: number
        }
        Relationships: []
      }
      airbnb_accounts: {
        Row: {
          channex_channel_id: string
          connected_at: string
          disconnected_at: string | null
          id: string
          owner_id: string
          status: string
          title: string | null
        }
        ComputedFields: never
        Insert: {
          channex_channel_id: string
          connected_at?: string
          disconnected_at?: string | null
          id?: string
          owner_id: string
          status?: string
          title?: string | null
        }
        Update: {
          channex_channel_id?: string
          connected_at?: string
          disconnected_at?: string | null
          id?: string
          owner_id?: string
          status?: string
          title?: string | null
        }
        Relationships: []
      }
      airbnb_sender_credentials: {
        Row: {
          airbnb_user_id: string | null
          channex_channel_id: string
          encrypted_access_token: string
          encrypted_refresh_token: string | null
          expires_at: string | null
          id: string
          owner_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          airbnb_user_id?: string | null
          channex_channel_id: string
          encrypted_access_token: string
          encrypted_refresh_token?: string | null
          expires_at?: string | null
          id?: string
          owner_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          airbnb_user_id?: string | null
          channex_channel_id?: string
          encrypted_access_token?: string
          encrypted_refresh_token?: string | null
          expires_at?: string | null
          id?: string
          owner_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      app_user_connections: {
        Row: {
          connection_key_ciphertext: string
          connector_id: string
          created_at: string
          id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          connection_key_ciphertext: string
          connector_id: string
          created_at?: string
          id?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          connection_key_ciphertext?: string
          connector_id?: string
          created_at?: string
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      assistant_budget_settings: {
        Row: {
          daily_assistant_cost_limit_usd: number
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          daily_assistant_cost_limit_usd?: number
          tenant_id: string
          updated_at?: string
        }
        Update: {
          daily_assistant_cost_limit_usd?: number
          tenant_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      assistant_messages: {
        Row: {
          content: string
          created_at: string
          id: string
          meta: NonNullable<Json>
          role: string
          thread_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          id?: string
          meta?: NonNullable<Json>
          role: string
          thread_id: string
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          meta?: NonNullable<Json>
          role?: string
          thread_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assistant_messages_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "assistant_threads"
            referencedColumns: ["id"]
          },
        ]
      }
      assistant_threads: {
        Row: {
          created_at: string
          id: string
          title: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          title?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          title?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      assistant_turn_costs: {
        Row: {
          account_id: string | null
          budget_status: string
          calculated_cost_usd: number | null
          cost_basis: string
          created_at: string
          id: string
          input_tokens: number
          latency_ms: number | null
          model_id: string | null
          output_tokens: number
          property_id: string | null
          steps: number | null
          thread_id: string | null
          unattributed_reason: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          account_id?: string | null
          budget_status?: string
          calculated_cost_usd?: number | null
          cost_basis?: string
          created_at?: string
          id?: string
          input_tokens?: number
          latency_ms?: number | null
          model_id?: string | null
          output_tokens?: number
          property_id?: string | null
          steps?: number | null
          thread_id?: string | null
          unattributed_reason?: string | null
          user_id: string
        }
        Update: {
          account_id?: string | null
          budget_status?: string
          calculated_cost_usd?: number | null
          cost_basis?: string
          created_at?: string
          id?: string
          input_tokens?: number
          latency_ms?: number | null
          model_id?: string | null
          output_tokens?: number
          property_id?: string | null
          steps?: number | null
          thread_id?: string | null
          unattributed_reason?: string | null
          user_id?: string
        }
        Relationships: []
      }
      audit_logs: {
        Row: {
          action: string
          created_at: string
          entity_id: string | null
          entity_type: string | null
          id: string
          ip: string | null
          metadata: NonNullable<Json>
          user_agent: string | null
          user_email: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip?: string | null
          metadata?: NonNullable<Json>
          user_agent?: string | null
          user_email?: string | null
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip?: string | null
          metadata?: NonNullable<Json>
          user_agent?: string | null
          user_email?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      billing_period_snapshots: {
        Row: {
          active_listings: number
          billed_units: number
          courtesy: boolean
          created_at: string
          exempt: boolean
          listing_names: string[]
          monthly_cents: number
          owner_id: string
          period_date: string
          source: string
          terms: NonNullable<Json>
          unit_cents: number
        }
        ComputedFields: never
        Insert: {
          active_listings: number
          billed_units?: number
          courtesy?: boolean
          created_at?: string
          exempt?: boolean
          listing_names?: string[]
          monthly_cents?: number
          owner_id: string
          period_date: string
          source?: string
          terms?: NonNullable<Json>
          unit_cents?: number
        }
        Update: {
          active_listings?: number
          billed_units?: number
          courtesy?: boolean
          created_at?: string
          exempt?: boolean
          listing_names?: string[]
          monthly_cents?: number
          owner_id?: string
          period_date?: string
          source?: string
          terms?: NonNullable<Json>
          unit_cents?: number
        }
        Relationships: []
      }
      billing_sync_queue: {
        Row: {
          attempts: number
          last_error: string | null
          locked_until: string | null
          next_attempt_at: string
          owner_id: string
          requested_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          last_error?: string | null
          locked_until?: string | null
          next_attempt_at?: string
          owner_id: string
          requested_at?: string
        }
        Update: {
          attempts?: number
          last_error?: string | null
          locked_until?: string | null
          next_attempt_at?: string
          owner_id?: string
          requested_at?: string
        }
        Relationships: []
      }
      billing_terms: {
        Row: {
          billing_starts_at: string | null
          courtesy: boolean
          created_at: string
          min_units: number | null
          notes: string | null
          owner_id: string
          unit_cents: number | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          billing_starts_at?: string | null
          courtesy?: boolean
          created_at?: string
          min_units?: number | null
          notes?: string | null
          owner_id: string
          unit_cents?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          billing_starts_at?: string | null
          courtesy?: boolean
          created_at?: string
          min_units?: number | null
          notes?: string | null
          owner_id?: string
          unit_cents?: number | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      channex_account_settings: {
        Row: {
          changed_by: string | null
          created_at: string
          mode_changed_at: string
          operation_mode: string
          owner_id: string
          pricing_validated_at: string | null
          twin_prompt_answered_at: string | null
        }
        ComputedFields: never
        Insert: {
          changed_by?: string | null
          created_at?: string
          mode_changed_at?: string
          operation_mode?: string
          owner_id: string
          pricing_validated_at?: string | null
          twin_prompt_answered_at?: string | null
        }
        Update: {
          changed_by?: string | null
          created_at?: string
          mode_changed_at?: string
          operation_mode?: string
          owner_id?: string
          pricing_validated_at?: string | null
          twin_prompt_answered_at?: string | null
        }
        Relationships: []
      }
      channex_api_logs: {
        Row: {
          attempt: number
          batch_id: string | null
          created_at: string
          endpoint: string
          error: string | null
          http_status: number | null
          id: string
          is_ari: boolean
          method: string
          next_retry_at: string | null
          operation: string
          request: Json | null
          response: Json | null
          task_id: string | null
        }
        ComputedFields: never
        Insert: {
          attempt?: number
          batch_id?: string | null
          created_at?: string
          endpoint: string
          error?: string | null
          http_status?: number | null
          id?: string
          is_ari?: boolean
          method: string
          next_retry_at?: string | null
          operation: string
          request?: Json | null
          response?: Json | null
          task_id?: string | null
        }
        Update: {
          attempt?: number
          batch_id?: string | null
          created_at?: string
          endpoint?: string
          error?: string | null
          http_status?: number | null
          id?: string
          is_ari?: boolean
          method?: string
          next_retry_at?: string | null
          operation?: string
          request?: Json | null
          response?: Json | null
          task_id?: string | null
        }
        Relationships: []
      }
      channex_ari_calendar: {
        Row: {
          availability: number | null
          channex_property_id: string
          closed_to_arrival: boolean | null
          closed_to_departure: boolean | null
          date: string
          id: string
          max_stay: number | null
          min_stay: number | null
          rate: number | null
          rate_plan_id: string
          room_type_id: string
          stop_sell: boolean | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          availability?: number | null
          channex_property_id: string
          closed_to_arrival?: boolean | null
          closed_to_departure?: boolean | null
          date: string
          id?: string
          max_stay?: number | null
          min_stay?: number | null
          rate?: number | null
          rate_plan_id: string
          room_type_id: string
          stop_sell?: boolean | null
          updated_at?: string
        }
        Update: {
          availability?: number | null
          channex_property_id?: string
          closed_to_arrival?: boolean | null
          closed_to_departure?: boolean | null
          date?: string
          id?: string
          max_stay?: number | null
          min_stay?: number | null
          rate?: number | null
          rate_plan_id?: string
          room_type_id?: string
          stop_sell?: boolean | null
          updated_at?: string
        }
        Relationships: []
      }
      channex_ari_outbox: {
        Row: {
          attempts: number
          batch_id: string | null
          channex_property_id: string
          created_at: string
          created_by: string | null
          date_from: string
          date_to: string
          dedupe_key: string
          id: string
          kind: string
          last_error: string | null
          next_attempt_at: string
          payload: NonNullable<Json>
          rate_plan_id: string | null
          room_type_id: string | null
          sent_at: string | null
          source: string
          status: string
          task_id: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          batch_id?: string | null
          channex_property_id: string
          created_at?: string
          created_by?: string | null
          date_from: string
          date_to: string
          dedupe_key: string
          id?: string
          kind: string
          last_error?: string | null
          next_attempt_at?: string
          payload: NonNullable<Json>
          rate_plan_id?: string | null
          room_type_id?: string | null
          sent_at?: string | null
          source?: string
          status?: string
          task_id?: string | null
        }
        Update: {
          attempts?: number
          batch_id?: string | null
          channex_property_id?: string
          created_at?: string
          created_by?: string | null
          date_from?: string
          date_to?: string
          dedupe_key?: string
          id?: string
          kind?: string
          last_error?: string | null
          next_attempt_at?: string
          payload?: NonNullable<Json>
          rate_plan_id?: string | null
          room_type_id?: string | null
          sent_at?: string | null
          source?: string
          status?: string
          task_id?: string | null
        }
        Relationships: []
      }
      channex_booking_acks: {
        Row: {
          acked_at: string | null
          attempts: number
          booking_id: string | null
          created_at: string
          last_error: string | null
          revision_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          acked_at?: string | null
          attempts?: number
          booking_id?: string | null
          created_at?: string
          last_error?: string | null
          revision_id: string
          status?: string
        }
        Update: {
          acked_at?: string | null
          attempts?: number
          booking_id?: string | null
          created_at?: string
          last_error?: string | null
          revision_id?: string
          status?: string
        }
        Relationships: []
      }
      channex_calendar_import: {
        Row: {
          availability: number | null
          booked: number | null
          channex_property_id: string | null
          closed_to_arrival: boolean | null
          closed_to_departure: boolean | null
          date: string
          max_stay: number | null
          min_stay: number | null
          property_id: string | null
          rate: number | null
          rate_plan_id: string
          room_type_id: string | null
          source: string
          stop_sell: boolean | null
          synced_at: string
        }
        ComputedFields: never
        Insert: {
          availability?: number | null
          booked?: number | null
          channex_property_id?: string | null
          closed_to_arrival?: boolean | null
          closed_to_departure?: boolean | null
          date: string
          max_stay?: number | null
          min_stay?: number | null
          property_id?: string | null
          rate?: number | null
          rate_plan_id: string
          room_type_id?: string | null
          source?: string
          stop_sell?: boolean | null
          synced_at?: string
        }
        Update: {
          availability?: number | null
          booked?: number | null
          channex_property_id?: string | null
          closed_to_arrival?: boolean | null
          closed_to_departure?: boolean | null
          date?: string
          max_stay?: number | null
          min_stay?: number | null
          property_id?: string | null
          rate?: number | null
          rate_plan_id?: string
          room_type_id?: string | null
          source?: string
          stop_sell?: boolean | null
          synced_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "channex_calendar_import_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      channex_pricing_keys: {
        Row: {
          api_key: string
          channex_key_id: string
          created_at: string
          owner_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          api_key: string
          channex_key_id: string
          created_at?: string
          owner_id: string
          updated_at?: string
        }
        Update: {
          api_key?: string
          channex_key_id?: string
          created_at?: string
          owner_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      channex_raw_records: {
        Row: {
          channex_id: string
          channex_property_id: string | null
          entity_type: string
          first_seen_at: string
          id: string
          last_synced_at: string
          parent_id: string | null
          payload: NonNullable<Json>
          property_id: string | null
          source: string
        }
        ComputedFields: never
        Insert: {
          channex_id: string
          channex_property_id?: string | null
          entity_type: string
          first_seen_at?: string
          id?: string
          last_synced_at?: string
          parent_id?: string | null
          payload: NonNullable<Json>
          property_id?: string | null
          source?: string
        }
        Update: {
          channex_id?: string
          channex_property_id?: string | null
          entity_type?: string
          first_seen_at?: string
          id?: string
          last_synced_at?: string
          parent_id?: string | null
          payload?: NonNullable<Json>
          property_id?: string | null
          source?: string
        }
        Relationships: []
      }
      channex_schema_registry: {
        Row: {
          alerted_at: string | null
          empty_count: number
          filled_count: number
          filled_streak: number
          first_seen_at: string
          last_filled_at: string | null
          last_seen_at: string
          last_state: string
          masked_count: number
          missing_count: number
          path: string
          source: string
        }
        ComputedFields: never
        Insert: {
          alerted_at?: string | null
          empty_count?: number
          filled_count?: number
          filled_streak?: number
          first_seen_at?: string
          last_filled_at?: string | null
          last_seen_at?: string
          last_state?: string
          masked_count?: number
          missing_count?: number
          path: string
          source: string
        }
        Update: {
          alerted_at?: string | null
          empty_count?: number
          filled_count?: number
          filled_streak?: number
          first_seen_at?: string
          last_filled_at?: string | null
          last_seen_at?: string
          last_state?: string
          masked_count?: number
          missing_count?: number
          path?: string
          source?: string
        }
        Relationships: []
      }
      channex_twin_links: {
        Row: {
          channel_id: string
          created_at: string
          created_by: string | null
          id: string
          last_error: string | null
          last_sync_at: string | null
          owner_id: string | null
          primary_channex_property_id: string
          primary_listing_id: string
          primary_rate_plan_id: string
          primary_room_type_id: string
          primary_title: string | null
          property_id: string | null
          status: string
          twin_channex_property_id: string
          twin_listing_id: string
          twin_rate_plan_id: string
          twin_room_type_id: string
          twin_title: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          channel_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          last_error?: string | null
          last_sync_at?: string | null
          owner_id?: string | null
          primary_channex_property_id: string
          primary_listing_id: string
          primary_rate_plan_id: string
          primary_room_type_id: string
          primary_title?: string | null
          property_id?: string | null
          status?: string
          twin_channex_property_id: string
          twin_listing_id: string
          twin_rate_plan_id: string
          twin_room_type_id: string
          twin_title?: string | null
          updated_at?: string
        }
        Update: {
          channel_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          last_error?: string | null
          last_sync_at?: string | null
          owner_id?: string | null
          primary_channex_property_id?: string
          primary_listing_id?: string
          primary_rate_plan_id?: string
          primary_room_type_id?: string
          primary_title?: string | null
          property_id?: string | null
          status?: string
          twin_channex_property_id?: string
          twin_listing_id?: string
          twin_rate_plan_id?: string
          twin_room_type_id?: string
          twin_title?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "channex_twin_links_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      channex_unit_locks: {
        Row: {
          locked_at: string
          property_id: string
        }
        ComputedFields: never
        Insert: {
          locked_at?: string
          property_id: string
        }
        Update: {
          locked_at?: string
          property_id?: string
        }
        Relationships: []
      }
      channex_writeback_log: {
        Row: {
          after: Json | null
          before: Json | null
          created_at: string
          error: string | null
          http_status: number | null
          id: string
          operation: string
          owner_id: string | null
          property_id: string | null
          request: Json | null
          response: Json | null
          source: string
          status: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          after?: Json | null
          before?: Json | null
          created_at?: string
          error?: string | null
          http_status?: number | null
          id?: string
          operation: string
          owner_id?: string | null
          property_id?: string | null
          request?: Json | null
          response?: Json | null
          source?: string
          status?: string
          user_id?: string | null
        }
        Update: {
          after?: Json | null
          before?: Json | null
          created_at?: string
          error?: string | null
          http_status?: number | null
          id?: string
          operation?: string
          owner_id?: string | null
          property_id?: string | null
          request?: Json | null
          response?: Json | null
          source?: string
          status?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "channex_writeback_log_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_message_feedback: {
        Row: {
          behavior_id: string | null
          conversation_id: string
          created_at: string
          id: string
          marked_by: string | null
          message_id: string
          owner_id: string
          property_id: string
          reason: string | null
          resolved: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          behavior_id?: string | null
          conversation_id: string
          created_at?: string
          id?: string
          marked_by?: string | null
          message_id: string
          owner_id: string
          property_id: string
          reason?: string | null
          resolved?: boolean
          updated_at?: string
        }
        Update: {
          behavior_id?: string | null
          conversation_id?: string
          created_at?: string
          id?: string
          marked_by?: string | null
          message_id?: string
          owner_id?: string
          property_id?: string
          reason?: string | null
          resolved?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_message_feedback_behavior_id_fkey"
            columns: ["behavior_id"]
            isOneToOne: false
            referencedRelation: "host_behavior"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_message_feedback_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "property_chat_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_message_feedback_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: true
            referencedRelation: "property_chat_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_message_feedback_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      city_daily_news: {
        Row: {
          city_key: string
          created_at: string
          date: string
          items: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          city_key: string
          created_at?: string
          date: string
          items?: NonNullable<Json>
        }
        Update: {
          city_key?: string
          created_at?: string
          date?: string
          items?: NonNullable<Json>
        }
        Relationships: []
      }
      city_daily_pulse: {
        Row: {
          city_key: string
          created_at: string
          date: string
          id: string
          items: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          city_key: string
          created_at?: string
          date: string
          id?: string
          items: NonNullable<Json>
        }
        Update: {
          city_key?: string
          created_at?: string
          date?: string
          id?: string
          items?: NonNullable<Json>
        }
        Relationships: []
      }
      city_reference_group_members: {
        Row: {
          group_id: string
          joined_at: string
          property_id: string
        }
        ComputedFields: never
        Insert: {
          group_id: string
          joined_at?: string
          property_id: string
        }
        Update: {
          group_id?: string
          joined_at?: string
          property_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "city_reference_group_members_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "city_reference_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "city_reference_group_members_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: true
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      city_reference_groups: {
        Row: {
          city_key: string
          created_at: string
          created_by: string
          id: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          city_key: string
          created_at?: string
          created_by: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          city_key?: string
          created_at?: string
          created_by?: string
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      city_reference_jobs: {
        Row: {
          city_key: string
          city_label: string
          country: string
          created_at: string
          id: string
          last_message: string | null
          last_refreshed_at: string | null
          last_status: string | null
          state: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          city_key: string
          city_label: string
          country?: string
          created_at?: string
          id?: string
          last_message?: string | null
          last_refreshed_at?: string | null
          last_status?: string | null
          state?: string | null
          updated_at?: string
        }
        Update: {
          city_key?: string
          city_label?: string
          country?: string
          created_at?: string
          id?: string
          last_message?: string | null
          last_refreshed_at?: string | null
          last_status?: string | null
          state?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      city_references: {
        Row: {
          address: string | null
          category: string
          city_key: string
          city_label: string
          country: string
          created_at: string
          display_order: number
          excluded_at: string | null
          group_id: string | null
          id: string
          image_url: string | null
          is_hidden: boolean
          last_synced_at: string | null
          lat: number | null
          lng: number | null
          maps_url: string | null
          name: string
          note: string | null
          opening_hours: string[] | null
          place_id: string | null
          primary_type: string | null
          property_id: string | null
          rating: number | null
          source: string
          state: string | null
          type: string
          updated_at: string
          user_ratings_total: number | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          category: string
          city_key: string
          city_label: string
          country?: string
          created_at?: string
          display_order?: number
          excluded_at?: string | null
          group_id?: string | null
          id?: string
          image_url?: string | null
          is_hidden?: boolean
          last_synced_at?: string | null
          lat?: number | null
          lng?: number | null
          maps_url?: string | null
          name: string
          note?: string | null
          opening_hours?: string[] | null
          place_id?: string | null
          primary_type?: string | null
          property_id?: string | null
          rating?: number | null
          source?: string
          state?: string | null
          type: string
          updated_at?: string
          user_ratings_total?: number | null
        }
        Update: {
          address?: string | null
          category?: string
          city_key?: string
          city_label?: string
          country?: string
          created_at?: string
          display_order?: number
          excluded_at?: string | null
          group_id?: string | null
          id?: string
          image_url?: string | null
          is_hidden?: boolean
          last_synced_at?: string | null
          lat?: number | null
          lng?: number | null
          maps_url?: string | null
          name?: string
          note?: string | null
          opening_hours?: string[] | null
          place_id?: string | null
          primary_type?: string | null
          property_id?: string | null
          rating?: number | null
          source?: string
          state?: string | null
          type?: string
          updated_at?: string
          user_ratings_total?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "city_references_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "city_reference_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "city_references_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      clicksign_documents: {
        Row: {
          account_owner_id: string
          created_at: string
          document_key: string
          finished_at: string | null
          guest_name: string | null
          id: string
          name: string | null
          property_id: string | null
          raw: Json | null
          signers: NonNullable<Json>
          stakeholder_id: string | null
          stakeholder_type: string | null
          status: string | null
          synced_at: string
          updated_at: string
          url_original: string | null
          url_signed: string | null
        }
        ComputedFields: never
        Insert: {
          account_owner_id: string
          created_at?: string
          document_key: string
          finished_at?: string | null
          guest_name?: string | null
          id?: string
          name?: string | null
          property_id?: string | null
          raw?: Json | null
          signers?: NonNullable<Json>
          stakeholder_id?: string | null
          stakeholder_type?: string | null
          status?: string | null
          synced_at?: string
          updated_at?: string
          url_original?: string | null
          url_signed?: string | null
        }
        Update: {
          account_owner_id?: string
          created_at?: string
          document_key?: string
          finished_at?: string | null
          guest_name?: string | null
          id?: string
          name?: string | null
          property_id?: string | null
          raw?: Json | null
          signers?: NonNullable<Json>
          stakeholder_id?: string | null
          stakeholder_type?: string | null
          status?: string | null
          synced_at?: string
          updated_at?: string
          url_original?: string | null
          url_signed?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "clicksign_documents_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      email_send_log: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          message_id: string | null
          metadata: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email?: string
          status?: string
          template_name?: string
        }
        Relationships: []
      }
      email_send_state: {
        Row: {
          auth_email_ttl_minutes: number
          batch_size: number
          id: number
          retry_after_until: string | null
          send_delay_ms: number
          transactional_email_ttl_minutes: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Update: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Relationships: []
      }
      email_unsubscribe_tokens: {
        Row: {
          created_at: string
          email: string
          id: string
          token: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          token: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          token?: string
          used_at?: string | null
        }
        Relationships: []
      }
      fila_webhooks_channex: {
        Row: {
          created_at: string
          erro: string | null
          evento: string | null
          id: number
          payload: NonNullable<Json>
          processado: boolean
          processado_em: string | null
          tentativas: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          erro?: string | null
          evento?: string | null
          id?: never
          payload: NonNullable<Json>
          processado?: boolean
          processado_em?: string | null
          tentativas?: number
        }
        Update: {
          created_at?: string
          erro?: string | null
          evento?: string | null
          id?: never
          payload?: NonNullable<Json>
          processado?: boolean
          processado_em?: string | null
          tentativas?: number
        }
        Relationships: []
      }
      fiscal_attempt_evidence: {
        Row: {
          attempt_id: string | null
          body_hash: string | null
          body_redacted: Json | null
          http_status: number | null
          id: string
          kind: string
          operation_id: string
          recorded_at: string
          response_class: string | null
        }
        ComputedFields: never
        Insert: {
          attempt_id?: string | null
          body_hash?: string | null
          body_redacted?: Json | null
          http_status?: number | null
          id?: string
          kind: string
          operation_id: string
          recorded_at?: string
          response_class?: string | null
        }
        Update: {
          attempt_id?: string | null
          body_hash?: string | null
          body_redacted?: Json | null
          http_status?: number | null
          id?: string
          kind?: string
          operation_id?: string
          recorded_at?: string
          response_class?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fiscal_attempt_evidence_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "fiscal_operation_attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fiscal_attempt_evidence_operation_id_fkey"
            columns: ["operation_id"]
            isOneToOne: false
            referencedRelation: "fiscal_operations"
            referencedColumns: ["id"]
          },
        ]
      }
      fiscal_audit: {
        Row: {
          action: string
          actor: string | null
          created_at: string
          detail: NonNullable<Json>
          entity: string
          entity_id: string | null
          id: number
          owner_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor?: string | null
          created_at?: string
          detail?: NonNullable<Json>
          entity: string
          entity_id?: string | null
          id?: never
          owner_id?: string | null
        }
        Update: {
          action?: string
          actor?: string | null
          created_at?: string
          detail?: NonNullable<Json>
          entity?: string
          entity_id?: string | null
          id?: never
          owner_id?: string | null
        }
        Relationships: []
      }
      fiscal_authorization_consumptions: {
        Row: {
          attempt_id: string
          authorization_id: string
          consumed_at: string
          id: string
          operation_id: string
          trigger_current_user: string
          trigger_origin: string | null
          trigger_request_id: string | null
          trigger_session_user: string
        }
        ComputedFields: never
        Insert: {
          attempt_id: string
          authorization_id: string
          consumed_at?: string
          id?: string
          operation_id: string
          trigger_current_user?: string
          trigger_origin?: string | null
          trigger_request_id?: string | null
          trigger_session_user?: string
        }
        Update: {
          attempt_id?: string
          authorization_id?: string
          consumed_at?: string
          id?: string
          operation_id?: string
          trigger_current_user?: string
          trigger_origin?: string | null
          trigger_request_id?: string | null
          trigger_session_user?: string
        }
        Relationships: [
          {
            foreignKeyName: "fiscal_authorization_consumptions_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "fiscal_operation_attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fiscal_authorization_consumptions_authorization_id_fkey"
            columns: ["authorization_id"]
            isOneToOne: true
            referencedRelation: "fiscal_operation_authorizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fiscal_authorization_consumptions_operation_id_fkey"
            columns: ["operation_id"]
            isOneToOne: false
            referencedRelation: "fiscal_operations"
            referencedColumns: ["id"]
          },
        ]
      }
      fiscal_companies: {
        Row: {
          approximate_taxes: string
          capabilities: NonNullable<Json>
          certificate_updated_at: string | null
          certificate_valid_until: string | null
          cnae_code: string | null
          cnae_description: string | null
          connection_id: string
          contact_email: string | null
          contact_phone: string | null
          created_at: string
          dps_next_number: number
          dps_series: string
          ibge_city_code: string | null
          id: string
          invoice_note: string | null
          legal_name: string
          municipal_registration: string | null
          owner_id: string
          provider_company_ref: string | null
          simples_option: string | null
          soft_deleted_at: string | null
          special_regime: number
          status: string
          tax_id: string
          trade_name: string | null
          updated_at: string
          withholding_text_csrf: string | null
          withholding_text_inss: string | null
          withholding_text_ir: string | null
        }
        ComputedFields: never
        Insert: {
          approximate_taxes?: string
          capabilities?: NonNullable<Json>
          certificate_updated_at?: string | null
          certificate_valid_until?: string | null
          cnae_code?: string | null
          cnae_description?: string | null
          connection_id: string
          contact_email?: string | null
          contact_phone?: string | null
          created_at?: string
          dps_next_number?: number
          dps_series?: string
          ibge_city_code?: string | null
          id?: string
          invoice_note?: string | null
          legal_name: string
          municipal_registration?: string | null
          owner_id: string
          provider_company_ref?: string | null
          simples_option?: string | null
          soft_deleted_at?: string | null
          special_regime?: number
          status?: string
          tax_id: string
          trade_name?: string | null
          updated_at?: string
          withholding_text_csrf?: string | null
          withholding_text_inss?: string | null
          withholding_text_ir?: string | null
        }
        Update: {
          approximate_taxes?: string
          capabilities?: NonNullable<Json>
          certificate_updated_at?: string | null
          certificate_valid_until?: string | null
          cnae_code?: string | null
          cnae_description?: string | null
          connection_id?: string
          contact_email?: string | null
          contact_phone?: string | null
          created_at?: string
          dps_next_number?: number
          dps_series?: string
          ibge_city_code?: string | null
          id?: string
          invoice_note?: string | null
          legal_name?: string
          municipal_registration?: string | null
          owner_id?: string
          provider_company_ref?: string | null
          simples_option?: string | null
          soft_deleted_at?: string | null
          special_regime?: number
          status?: string
          tax_id?: string
          trade_name?: string | null
          updated_at?: string
          withholding_text_csrf?: string | null
          withholding_text_inss?: string | null
          withholding_text_ir?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fiscal_companies_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "fiscal_provider_connections"
            referencedColumns: ["id"]
          },
        ]
      }
      fiscal_document_files: {
        Row: {
          company_id: string
          created_at: string
          document_id: string
          id: string
          kind: string
          owner_id: string
          retain_until: string
          sha256: string
          size_bytes: number
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          document_id: string
          id?: string
          kind: string
          owner_id: string
          retain_until?: string
          sha256: string
          size_bytes: number
          storage_path: string
        }
        Update: {
          company_id?: string
          created_at?: string
          document_id?: string
          id?: string
          kind?: string
          owner_id?: string
          retain_until?: string
          sha256?: string
          size_bytes?: number
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "fiscal_document_files_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "fiscal_companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fiscal_document_files_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "fiscal_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      fiscal_documents: {
        Row: {
          access_key: string | null
          authorized_at: string | null
          company_id: string
          created_at: string
          direction: string
          document_kind: string
          id: string
          last_query_at: string | null
          natural_key: string
          owner_id: string
          protocol: string | null
          ref: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          access_key?: string | null
          authorized_at?: string | null
          company_id: string
          created_at?: string
          direction: string
          document_kind: string
          id?: string
          last_query_at?: string | null
          natural_key: string
          owner_id: string
          protocol?: string | null
          ref?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          access_key?: string | null
          authorized_at?: string | null
          company_id?: string
          created_at?: string
          direction?: string
          document_kind?: string
          id?: string
          last_query_at?: string | null
          natural_key?: string
          owner_id?: string
          protocol?: string | null
          ref?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fiscal_documents_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "fiscal_companies"
            referencedColumns: ["id"]
          },
        ]
      }
      fiscal_operation_attempts: {
        Row: {
          adapter_version: string
          attempt_no: number
          id: string
          operation_id: string
          payload_hash: string
          planned_at: string
          ref: string
          resolution: string | null
          resolved_at: string | null
          responded_at: string | null
          sent_at: string | null
          state: string
          unknown_at: string | null
          unknown_reason: string | null
        }
        ComputedFields: never
        Insert: {
          adapter_version: string
          attempt_no: number
          id?: string
          operation_id: string
          payload_hash: string
          planned_at?: string
          ref: string
          resolution?: string | null
          resolved_at?: string | null
          responded_at?: string | null
          sent_at?: string | null
          state?: string
          unknown_at?: string | null
          unknown_reason?: string | null
        }
        Update: {
          adapter_version?: string
          attempt_no?: number
          id?: string
          operation_id?: string
          payload_hash?: string
          planned_at?: string
          ref?: string
          resolution?: string | null
          resolved_at?: string | null
          responded_at?: string | null
          sent_at?: string | null
          state?: string
          unknown_at?: string | null
          unknown_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fiscal_operation_attempts_operation_id_fkey"
            columns: ["operation_id"]
            isOneToOne: false
            referencedRelation: "fiscal_operations"
            referencedColumns: ["id"]
          },
        ]
      }
      fiscal_operation_authorizations: {
        Row: {
          authorized_by: string
          config_version: number
          created_at: string
          dispatch_mode: string
          expires_at: string
          id: string
          key_fingerprint: string
          operation_id: string
          owner_id: string
          payload_hash: string
          signature: string
        }
        ComputedFields: never
        Insert: {
          authorized_by: string
          config_version: number
          created_at?: string
          dispatch_mode?: string
          expires_at: string
          id?: string
          key_fingerprint: string
          operation_id: string
          owner_id: string
          payload_hash: string
          signature: string
        }
        Update: {
          authorized_by?: string
          config_version?: number
          created_at?: string
          dispatch_mode?: string
          expires_at?: string
          id?: string
          key_fingerprint?: string
          operation_id?: string
          owner_id?: string
          payload_hash?: string
          signature?: string
        }
        Relationships: [
          {
            foreignKeyName: "fiscal_operation_authorizations_operation_id_fkey"
            columns: ["operation_id"]
            isOneToOne: false
            referencedRelation: "fiscal_operations"
            referencedColumns: ["id"]
          },
        ]
      }
      fiscal_operations: {
        Row: {
          company_id: string
          created_at: string
          created_by: string
          document_id: string | null
          id: string
          kind: string
          owner_id: string
          payload: NonNullable<Json>
          payload_hash: string
          ref: string
          state: string
          state_reason: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          created_at?: string
          created_by: string
          document_id?: string | null
          id?: string
          kind: string
          owner_id: string
          payload: NonNullable<Json>
          payload_hash: string
          ref: string
          state?: string
          state_reason?: string | null
          updated_at?: string
        }
        Update: {
          company_id?: string
          created_at?: string
          created_by?: string
          document_id?: string | null
          id?: string
          kind?: string
          owner_id?: string
          payload?: NonNullable<Json>
          payload_hash?: string
          ref?: string
          state?: string
          state_reason?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fiscal_operations_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "fiscal_companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fiscal_operations_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "fiscal_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      fiscal_provider_connections: {
        Row: {
          base_url: string
          created_at: string
          environment: string
          id: string
          initial_sync_at: string | null
          last_error_code: string | null
          last_ok_at: string | null
          owner_id: string | null
          provider: string
          secret_ref: Json | null
          status: string
          token_fingerprint: string | null
          updated_at: string
          webhook_secret_hash: string | null
        }
        ComputedFields: never
        Insert: {
          base_url: string
          created_at?: string
          environment: string
          id?: string
          initial_sync_at?: string | null
          last_error_code?: string | null
          last_ok_at?: string | null
          owner_id?: string | null
          provider?: string
          secret_ref?: Json | null
          status?: string
          token_fingerprint?: string | null
          updated_at?: string
          webhook_secret_hash?: string | null
        }
        Update: {
          base_url?: string
          created_at?: string
          environment?: string
          id?: string
          initial_sync_at?: string | null
          last_error_code?: string | null
          last_ok_at?: string | null
          owner_id?: string | null
          provider?: string
          secret_ref?: Json | null
          status?: string
          token_fingerprint?: string | null
          updated_at?: string
          webhook_secret_hash?: string | null
        }
        Relationships: []
      }
      fiscal_services: {
        Row: {
          cclass_trib: string | null
          company_id: string
          created_at: string
          cst: string | null
          description: string
          id: string
          inss_pct: number | null
          ir_pct: number | null
          is_default: boolean
          national_code: string
          nbs_code: string | null
          operation_indicator: string | null
          owner_id: string
          service_code: string | null
          soft_deleted_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cclass_trib?: string | null
          company_id: string
          created_at?: string
          cst?: string | null
          description: string
          id?: string
          inss_pct?: number | null
          ir_pct?: number | null
          is_default?: boolean
          national_code: string
          nbs_code?: string | null
          operation_indicator?: string | null
          owner_id: string
          service_code?: string | null
          soft_deleted_at?: string | null
          updated_at?: string
        }
        Update: {
          cclass_trib?: string | null
          company_id?: string
          created_at?: string
          cst?: string | null
          description?: string
          id?: string
          inss_pct?: number | null
          ir_pct?: number | null
          is_default?: boolean
          national_code?: string
          nbs_code?: string | null
          operation_indicator?: string | null
          owner_id?: string
          service_code?: string | null
          soft_deleted_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fiscal_services_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "fiscal_companies"
            referencedColumns: ["id"]
          },
        ]
      }
      fiscal_tenant_enablement: {
        Row: {
          enabled: boolean
          enabled_at: string | null
          enabled_by: string | null
          note: string | null
          owner_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          enabled_at?: string | null
          enabled_by?: string | null
          note?: string | null
          owner_id: string
          updated_at?: string
        }
        Update: {
          enabled?: boolean
          enabled_at?: string | null
          enabled_by?: string | null
          note?: string | null
          owner_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      fiscal_webhook_events: {
        Row: {
          attempts: number
          body_hash: string
          body_redacted: NonNullable<Json>
          claimed_until: string | null
          connection_id: string
          dedupe_key: string
          id: string
          last_error: string | null
          owner_id: string | null
          processed_at: string | null
          received_at: string
          ref: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          body_hash: string
          body_redacted: NonNullable<Json>
          claimed_until?: string | null
          connection_id: string
          dedupe_key: string
          id?: string
          last_error?: string | null
          owner_id?: string | null
          processed_at?: string | null
          received_at?: string
          ref?: string | null
          status?: string
        }
        Update: {
          attempts?: number
          body_hash?: string
          body_redacted?: NonNullable<Json>
          claimed_until?: string | null
          connection_id?: string
          dedupe_key?: string
          id?: string
          last_error?: string | null
          owner_id?: string | null
          processed_at?: string | null
          received_at?: string
          ref?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "fiscal_webhook_events_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "fiscal_provider_connections"
            referencedColumns: ["id"]
          },
        ]
      }
      full_connect_conductors: {
        Row: {
          created_at: string
          property_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          property_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          property_id?: string
          user_id?: string
        }
        Relationships: []
      }
      guest_ai_generation_traces: {
        Row: {
          attempts: number | null
          autonomous: boolean
          blocked_detail: string | null
          blocked_reply: string | null
          created_at: string
          failed_stage: string | null
          final_code: string | null
          final_kind: string | null
          id: number
          remaining_ms: number | null
          retry_reason: string | null
          suggestion_id: string
          tool_rounds: number | null
          total_ms: number | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number | null
          autonomous: boolean
          blocked_detail?: string | null
          blocked_reply?: string | null
          created_at?: string
          failed_stage?: string | null
          final_code?: string | null
          final_kind?: string | null
          id?: never
          remaining_ms?: number | null
          retry_reason?: string | null
          suggestion_id: string
          tool_rounds?: number | null
          total_ms?: number | null
        }
        Update: {
          attempts?: number | null
          autonomous?: boolean
          blocked_detail?: string | null
          blocked_reply?: string | null
          created_at?: string
          failed_stage?: string | null
          final_code?: string | null
          final_kind?: string | null
          id?: never
          remaining_ms?: number | null
          retry_reason?: string | null
          suggestion_id?: string
          tool_rounds?: number | null
          total_ms?: number | null
        }
        Relationships: []
      }
      guest_ai_guest_identities: {
        Row: {
          canonical_id: string
          created_at: string
          kind: string
          status: string
          tenant_id: string
          updated_at: string
          value: string
        }
        ComputedFields: never
        Insert: {
          canonical_id: string
          created_at?: string
          kind: string
          status?: string
          tenant_id: string
          updated_at?: string
          value: string
        }
        Update: {
          canonical_id?: string
          created_at?: string
          kind?: string
          status?: string
          tenant_id?: string
          updated_at?: string
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: "guest_ai_guest_identities_profile_fk"
            columns: ["tenant_id", "canonical_id"]
            isOneToOne: false
            referencedRelation: "guest_ai_guest_profiles"
            referencedColumns: ["tenant_id", "canonical_id"]
          },
        ]
      }
      guest_ai_guest_profiles: {
        Row: {
          behavioral_notes: NonNullable<Json>
          canonical_id: string
          created_at: string
          guest_name: string | null
          internal_assessment: NonNullable<Json>
          last_stay_checkout: string | null
          ota_account_ids: string[]
          phones: string[]
          stay_count: number
          stay_summaries: NonNullable<Json>
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          behavioral_notes?: NonNullable<Json>
          canonical_id?: string
          created_at?: string
          guest_name?: string | null
          internal_assessment?: NonNullable<Json>
          last_stay_checkout?: string | null
          ota_account_ids?: string[]
          phones?: string[]
          stay_count?: number
          stay_summaries?: NonNullable<Json>
          tenant_id: string
          updated_at?: string
        }
        Update: {
          behavioral_notes?: NonNullable<Json>
          canonical_id?: string
          created_at?: string
          guest_name?: string | null
          internal_assessment?: NonNullable<Json>
          last_stay_checkout?: string | null
          ota_account_ids?: string[]
          phones?: string[]
          stay_count?: number
          stay_summaries?: NonNullable<Json>
          tenant_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      guest_ai_human_decisions: {
        Row: {
          ai_reply_message_id: string | null
          ai_reply_status: string
          consolidated_at: string | null
          consolidated_by: string | null
          consolidated_choice: string | null
          consolidated_scope: string | null
          conversation_id: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decided_option_id: string | null
          id: string
          kind: string
          options: NonNullable<Json>
          property_id: string
          question_text: string
          status: string
          tenant_id: string
          trigger_message_id: string
        }
        ComputedFields: never
        Insert: {
          ai_reply_message_id?: string | null
          ai_reply_status?: string
          consolidated_at?: string | null
          consolidated_by?: string | null
          consolidated_choice?: string | null
          consolidated_scope?: string | null
          conversation_id: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decided_option_id?: string | null
          id?: string
          kind: string
          options: NonNullable<Json>
          property_id: string
          question_text: string
          status?: string
          tenant_id: string
          trigger_message_id: string
        }
        Update: {
          ai_reply_message_id?: string | null
          ai_reply_status?: string
          consolidated_at?: string | null
          consolidated_by?: string | null
          consolidated_choice?: string | null
          consolidated_scope?: string | null
          conversation_id?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decided_option_id?: string | null
          id?: string
          kind?: string
          options?: NonNullable<Json>
          property_id?: string
          question_text?: string
          status?: string
          tenant_id?: string
          trigger_message_id?: string
        }
        Relationships: []
      }
      guest_ai_incidents: {
        Row: {
          category: string | null
          conversation_id: string
          id: string
          opened_at: string
          opened_message_id: string | null
          property_id: string
          reopened_count: number
          reservation_id: string | null
          resolution_reason: string | null
          resolved_at: string | null
          resolved_by: string | null
          severity: string
          status: string
          summary: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          conversation_id: string
          id?: string
          opened_at?: string
          opened_message_id?: string | null
          property_id: string
          reopened_count?: number
          reservation_id?: string | null
          resolution_reason?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          severity?: string
          status?: string
          summary: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          category?: string | null
          conversation_id?: string
          id?: string
          opened_at?: string
          opened_message_id?: string | null
          property_id?: string
          reopened_count?: number
          reservation_id?: string | null
          resolution_reason?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          severity?: string
          status?: string
          summary?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      guest_ai_learning_entries: {
        Row: {
          category: string
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string | null
          evidence_refs: string[]
          id: string
          owner_id: string
          property_id: string
          proposed_by: string
          source: string
          statement: string
          status: string
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          evidence_refs: string[]
          id?: string
          owner_id: string
          property_id: string
          proposed_by?: string
          source: string
          statement: string
          status?: string
        }
        Update: {
          category?: string
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string | null
          evidence_refs?: string[]
          id?: string
          owner_id?: string
          property_id?: string
          proposed_by?: string
          source?: string
          statement?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "guest_ai_learning_entries_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      guest_ai_learning_events: {
        Row: {
          actor: string | null
          at: string
          entry_id: string
          id: number
          note: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          actor?: string | null
          at?: string
          entry_id: string
          id?: never
          note?: string | null
          status: string
        }
        Update: {
          actor?: string | null
          at?: string
          entry_id?: string
          id?: never
          note?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "guest_ai_learning_events_entry_id_fkey"
            columns: ["entry_id"]
            isOneToOne: false
            referencedRelation: "guest_ai_learning_entries"
            referencedColumns: ["id"]
          },
        ]
      }
      guest_ai_listing_ai_periods: {
        Row: {
          basis: string
          id: string
          listing_id: string
          on_from: string
          on_to: string | null
          property_id: string
          recorded_at: string
        }
        ComputedFields: never
        Insert: {
          basis: string
          id?: string
          listing_id: string
          on_from: string
          on_to?: string | null
          property_id: string
          recorded_at?: string
        }
        Update: {
          basis?: string
          id?: string
          listing_id?: string
          on_from?: string
          on_to?: string | null
          property_id?: string
          recorded_at?: string
        }
        Relationships: []
      }
      guest_ai_ops_actions: {
        Row: {
          action: string
          applied_at: string | null
          card_after: Json | null
          card_before: NonNullable<Json>
          code: string | null
          conversation_id: string
          created_at: string
          evidence_message_id: string | null
          id: string
          madrugada: boolean
          mode: string
          outcome: string
          property_id: string
          proposed_date: string | null
          proposed_time: string | null
          reservation_id: string | null
          suggestion_id: string | null
          tenant_id: string
          trigger_message_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          applied_at?: string | null
          card_after?: Json | null
          card_before?: NonNullable<Json>
          code?: string | null
          conversation_id: string
          created_at?: string
          evidence_message_id?: string | null
          id?: string
          madrugada?: boolean
          mode: string
          outcome: string
          property_id: string
          proposed_date?: string | null
          proposed_time?: string | null
          reservation_id?: string | null
          suggestion_id?: string | null
          tenant_id: string
          trigger_message_id: string
        }
        Update: {
          action?: string
          applied_at?: string | null
          card_after?: Json | null
          card_before?: NonNullable<Json>
          code?: string | null
          conversation_id?: string
          created_at?: string
          evidence_message_id?: string | null
          id?: string
          madrugada?: boolean
          mode?: string
          outcome?: string
          property_id?: string
          proposed_date?: string | null
          proposed_time?: string | null
          reservation_id?: string | null
          suggestion_id?: string | null
          tenant_id?: string
          trigger_message_id?: string
        }
        Relationships: []
      }
      guest_ai_regional_situations: {
        Row: {
          ai_text: string
          city: string
          created_at: string
          created_by: string | null
          ended_at: string | null
          ended_by: string | null
          expires_at: string | null
          id: string
          kind: string
          neighborhoods: string
          owner_id: string
          source_conversation_id: string | null
          source_message_id: string | null
          starts_at: string
          status: string
          updated_at: string
          used_conversation_ids: string[]
        }
        ComputedFields: never
        Insert: {
          ai_text: string
          city: string
          created_at?: string
          created_by?: string | null
          ended_at?: string | null
          ended_by?: string | null
          expires_at?: string | null
          id?: string
          kind: string
          neighborhoods?: string
          owner_id: string
          source_conversation_id?: string | null
          source_message_id?: string | null
          starts_at?: string
          status?: string
          updated_at?: string
          used_conversation_ids?: string[]
        }
        Update: {
          ai_text?: string
          city?: string
          created_at?: string
          created_by?: string | null
          ended_at?: string | null
          ended_by?: string | null
          expires_at?: string | null
          id?: string
          kind?: string
          neighborhoods?: string
          owner_id?: string
          source_conversation_id?: string | null
          source_message_id?: string | null
          starts_at?: string
          status?: string
          updated_at?: string
          used_conversation_ids?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "guest_ai_regional_situations_source_conversation_id_fkey"
            columns: ["source_conversation_id"]
            isOneToOne: false
            referencedRelation: "property_chat_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      guest_ai_stay_memory_attempts: {
        Row: {
          call_sent: boolean | null
          cycle: number
          finished_at: string | null
          id: string
          lease_token: string
          outcome: string | null
          reason: string | null
          reservation_id: string
          started_at: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          call_sent?: boolean | null
          cycle: number
          finished_at?: string | null
          id?: string
          lease_token: string
          outcome?: string | null
          reason?: string | null
          reservation_id: string
          started_at?: string
          tenant_id: string
        }
        Update: {
          call_sent?: boolean | null
          cycle?: number
          finished_at?: string | null
          id?: string
          lease_token?: string
          outcome?: string | null
          reason?: string | null
          reservation_id?: string
          started_at?: string
          tenant_id?: string
        }
        Relationships: []
      }
      guest_ai_stay_memory_runs: {
        Row: {
          attempts: number
          canonical_id: string | null
          cycles: number
          deferrals: number
          lease_expires_at: string | null
          lease_token: string | null
          next_attempt_at: string | null
          reason: string | null
          reservation_id: string
          status: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          canonical_id?: string | null
          cycles?: number
          deferrals?: number
          lease_expires_at?: string | null
          lease_token?: string | null
          next_attempt_at?: string | null
          reason?: string | null
          reservation_id: string
          status: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          canonical_id?: string | null
          cycles?: number
          deferrals?: number
          lease_expires_at?: string | null
          lease_token?: string | null
          next_attempt_at?: string | null
          reason?: string | null
          reservation_id?: string
          status?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "guest_ai_stay_memory_runs_profile_fk"
            columns: ["tenant_id", "canonical_id"]
            isOneToOne: false
            referencedRelation: "guest_ai_guest_profiles"
            referencedColumns: ["tenant_id", "canonical_id"]
          },
        ]
      }
      guest_ai_turns: {
        Row: {
          context_credential_policy: string | null
          context_dossier_entries: number | null
          context_history_messages: number | null
          context_human_in_command: boolean | null
          context_reservation_linked: boolean | null
          context_sender_identity: string | null
          context_stay_phase: string | null
          conversation_id: string
          created_at: string
          expires_at: string
          gateway_cost_usd: number
          gateway_error: string | null
          gateway_input_tokens: number | null
          gateway_latency_ms: number | null
          gateway_output_tokens: number | null
          generation_attempts: number
          generation_finished_at: string | null
          generation_started_at: string
          handoff_needed: boolean
          handoff_urgency: string | null
          id: string
          intents: string[]
          internal_question: string | null
          model_id: string | null
          outcome_code: string | null
          outcome_kind: string | null
          property_id: string
          state: string
          strategy: string | null
          suggested_text: string | null
          surface: string
          tenant_id: string
          trigger_message_id: string
          updated_at: string
          warnings: string[]
          guest_ai_turn_summary: Json | null
        }
        ComputedFields: "guest_ai_turn_summary"
        Insert: {
          context_credential_policy?: string | null
          context_dossier_entries?: number | null
          context_history_messages?: number | null
          context_human_in_command?: boolean | null
          context_reservation_linked?: boolean | null
          context_sender_identity?: string | null
          context_stay_phase?: string | null
          conversation_id: string
          created_at?: string
          expires_at?: string
          gateway_cost_usd?: number
          gateway_error?: string | null
          gateway_input_tokens?: number | null
          gateway_latency_ms?: number | null
          gateway_output_tokens?: number | null
          generation_attempts?: number
          generation_finished_at?: string | null
          generation_started_at?: string
          handoff_needed?: boolean
          handoff_urgency?: string | null
          id?: string
          intents?: string[]
          internal_question?: string | null
          model_id?: string | null
          outcome_code?: string | null
          outcome_kind?: string | null
          property_id: string
          state?: string
          strategy?: string | null
          suggested_text?: string | null
          surface: string
          tenant_id: string
          trigger_message_id: string
          updated_at?: string
          warnings?: string[]
        }
        Update: {
          context_credential_policy?: string | null
          context_dossier_entries?: number | null
          context_history_messages?: number | null
          context_human_in_command?: boolean | null
          context_reservation_linked?: boolean | null
          context_sender_identity?: string | null
          context_stay_phase?: string | null
          conversation_id?: string
          created_at?: string
          expires_at?: string
          gateway_cost_usd?: number
          gateway_error?: string | null
          gateway_input_tokens?: number | null
          gateway_latency_ms?: number | null
          gateway_output_tokens?: number | null
          generation_attempts?: number
          generation_finished_at?: string | null
          generation_started_at?: string
          handoff_needed?: boolean
          handoff_urgency?: string | null
          id?: string
          intents?: string[]
          internal_question?: string | null
          model_id?: string | null
          outcome_code?: string | null
          outcome_kind?: string | null
          property_id?: string
          state?: string
          strategy?: string | null
          suggested_text?: string | null
          surface?: string
          tenant_id?: string
          trigger_message_id?: string
          updated_at?: string
          warnings?: string[]
        }
        Relationships: []
      }
      guest_arrival_status: {
        Row: {
          arrival_date_base: string | null
          arrival_date_override: string | null
          arrival_time_override: string | null
          arrival_time_source: string | null
          assigned_provider_id: string | null
          cleaning_approval_at: string | null
          cleaning_approval_by: string | null
          cleaning_approval_status: string | null
          cleaning_done_by: string | null
          cleaning_price_cents: number | null
          cleaning_price_original_cents: number | null
          cleaning_price_override_at: string | null
          cleaning_price_override_by: string | null
          cleaning_price_override_cents: number | null
          cleaning_price_override_reason: string | null
          cleaning_requested_price_cents: number | null
          cleaning_type: string | null
          concluded_at: string | null
          created_at: string
          credentials_released_at: string | null
          credentials_released_by: string | null
          done_at: string | null
          id: string
          kind: string
          late_checkout_approved_at: string | null
          late_checkout_by: string | null
          late_checkout_time: string | null
          log_id: string | null
          manual: boolean
          manual_cleaning_type: string | null
          manual_created_by: string | null
          manual_date: string | null
          manual_reservation_id: string | null
          muted_until: string | null
          note: string | null
          property_id: string
          reservation_id: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          arrival_date_base?: string | null
          arrival_date_override?: string | null
          arrival_time_override?: string | null
          arrival_time_source?: string | null
          assigned_provider_id?: string | null
          cleaning_approval_at?: string | null
          cleaning_approval_by?: string | null
          cleaning_approval_status?: string | null
          cleaning_done_by?: string | null
          cleaning_price_cents?: number | null
          cleaning_price_original_cents?: number | null
          cleaning_price_override_at?: string | null
          cleaning_price_override_by?: string | null
          cleaning_price_override_cents?: number | null
          cleaning_price_override_reason?: string | null
          cleaning_requested_price_cents?: number | null
          cleaning_type?: string | null
          concluded_at?: string | null
          created_at?: string
          credentials_released_at?: string | null
          credentials_released_by?: string | null
          done_at?: string | null
          id?: string
          kind: string
          late_checkout_approved_at?: string | null
          late_checkout_by?: string | null
          late_checkout_time?: string | null
          log_id?: string | null
          manual?: boolean
          manual_cleaning_type?: string | null
          manual_created_by?: string | null
          manual_date?: string | null
          manual_reservation_id?: string | null
          muted_until?: string | null
          note?: string | null
          property_id: string
          reservation_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          arrival_date_base?: string | null
          arrival_date_override?: string | null
          arrival_time_override?: string | null
          arrival_time_source?: string | null
          assigned_provider_id?: string | null
          cleaning_approval_at?: string | null
          cleaning_approval_by?: string | null
          cleaning_approval_status?: string | null
          cleaning_done_by?: string | null
          cleaning_price_cents?: number | null
          cleaning_price_original_cents?: number | null
          cleaning_price_override_at?: string | null
          cleaning_price_override_by?: string | null
          cleaning_price_override_cents?: number | null
          cleaning_price_override_reason?: string | null
          cleaning_requested_price_cents?: number | null
          cleaning_type?: string | null
          concluded_at?: string | null
          created_at?: string
          credentials_released_at?: string | null
          credentials_released_by?: string | null
          done_at?: string | null
          id?: string
          kind?: string
          late_checkout_approved_at?: string | null
          late_checkout_by?: string | null
          late_checkout_time?: string | null
          log_id?: string | null
          manual?: boolean
          manual_cleaning_type?: string | null
          manual_created_by?: string | null
          manual_date?: string | null
          manual_reservation_id?: string | null
          muted_until?: string | null
          note?: string | null
          property_id?: string
          reservation_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "guest_arrival_status_assigned_provider_id_fkey"
            columns: ["assigned_provider_id"]
            isOneToOne: false
            referencedRelation: "service_providers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guest_arrival_status_log_id_fkey"
            columns: ["log_id"]
            isOneToOne: false
            referencedRelation: "guide_access_logs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guest_arrival_status_manual_reservation_id_fkey"
            columns: ["manual_reservation_id"]
            isOneToOne: false
            referencedRelation: "property_reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guest_arrival_status_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guest_arrival_status_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "property_reservations"
            referencedColumns: ["id"]
          },
        ]
      }
      guest_push_subscriptions: {
        Row: {
          auth: string
          conversation_id: string | null
          created_at: string
          enabled: boolean
          endpoint: string
          guest_session_id: string
          id: string
          last_used_at: string | null
          p256dh: string
          property_id: string
          updated_at: string
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          auth: string
          conversation_id?: string | null
          created_at?: string
          enabled?: boolean
          endpoint: string
          guest_session_id: string
          id?: string
          last_used_at?: string | null
          p256dh: string
          property_id: string
          updated_at?: string
          user_agent?: string | null
        }
        Update: {
          auth?: string
          conversation_id?: string | null
          created_at?: string
          enabled?: boolean
          endpoint?: string
          guest_session_id?: string
          id?: string
          last_used_at?: string | null
          p256dh?: string
          property_id?: string
          updated_at?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "guest_push_subscriptions_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "property_chat_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guest_push_subscriptions_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      guide_access_logs: {
        Row: {
          checkin_date: string
          checkout_date: string | null
          created_at: string
          guest_arrival_time: string | null
          guest_documents: Json | null
          guest_name: string
          guest_phone: string | null
          guest_phone_country: string | null
          guest_vehicles: Json | null
          id: string
          property_id: string
          reservation_code: string | null
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          checkin_date: string
          checkout_date?: string | null
          created_at?: string
          guest_arrival_time?: string | null
          guest_documents?: Json | null
          guest_name: string
          guest_phone?: string | null
          guest_phone_country?: string | null
          guest_vehicles?: Json | null
          id?: string
          property_id: string
          reservation_code?: string | null
          user_agent?: string | null
        }
        Update: {
          checkin_date?: string
          checkout_date?: string | null
          created_at?: string
          guest_arrival_time?: string | null
          guest_documents?: Json | null
          guest_name?: string
          guest_phone?: string | null
          guest_phone_country?: string | null
          guest_vehicles?: Json | null
          id?: string
          property_id?: string
          reservation_code?: string | null
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "guide_access_logs_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      guide_section_events: {
        Row: {
          created_at: string
          guest_name: string | null
          guest_phone: string | null
          guest_session_id: string | null
          id: string
          page_path: string | null
          property_id: string
          section: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          guest_name?: string | null
          guest_phone?: string | null
          guest_session_id?: string | null
          id?: string
          page_path?: string | null
          property_id: string
          section: string
        }
        Update: {
          created_at?: string
          guest_name?: string | null
          guest_phone?: string | null
          guest_session_id?: string | null
          id?: string
          page_path?: string | null
          property_id?: string
          section?: string
        }
        Relationships: [
          {
            foreignKeyName: "guide_section_events_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      host_behavior: {
        Row: {
          audience: string
          body: string
          created_at: string
          enabled: boolean
          id: string
          owner_id: string
          position: number
          scope_property_id: string | null
          source: string
          source_property_id: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          audience?: string
          body: string
          created_at?: string
          enabled?: boolean
          id?: string
          owner_id: string
          position?: number
          scope_property_id?: string | null
          source?: string
          source_property_id?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          audience?: string
          body?: string
          created_at?: string
          enabled?: boolean
          id?: string
          owner_id?: string
          position?: number
          scope_property_id?: string | null
          source?: string
          source_property_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "host_behavior_scope_property_id_fkey"
            columns: ["scope_property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "host_behavior_source_property_id_fkey"
            columns: ["source_property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      host_faqs: {
        Row: {
          answer: string
          created_at: string
          id: string
          owner_id: string
          position: number
          question: string
          scope_property_id: string | null
          tags: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          answer: string
          created_at?: string
          id?: string
          owner_id: string
          position?: number
          question: string
          scope_property_id?: string | null
          tags?: string[]
          updated_at?: string
        }
        Update: {
          answer?: string
          created_at?: string
          id?: string
          owner_id?: string
          position?: number
          question?: string
          scope_property_id?: string | null
          tags?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "host_faqs_scope_property_id_fkey"
            columns: ["scope_property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      host_integration_credentials: {
        Row: {
          api_token_encrypted: string | null
          created_at: string
          environment: string
          last_error: string | null
          last_sync_at: string | null
          last_verified_at: string | null
          owner_id: string
          provider: string
          status: string
          updated_at: string
          webhook_last_event_at: string | null
          webhook_secret: string | null
        }
        ComputedFields: never
        Insert: {
          api_token_encrypted?: string | null
          created_at?: string
          environment?: string
          last_error?: string | null
          last_sync_at?: string | null
          last_verified_at?: string | null
          owner_id: string
          provider: string
          status?: string
          updated_at?: string
          webhook_last_event_at?: string | null
          webhook_secret?: string | null
        }
        Update: {
          api_token_encrypted?: string | null
          created_at?: string
          environment?: string
          last_error?: string | null
          last_sync_at?: string | null
          last_verified_at?: string | null
          owner_id?: string
          provider?: string
          status?: string
          updated_at?: string
          webhook_last_event_at?: string | null
          webhook_secret?: string | null
        }
        Relationships: []
      }
      host_knowledge: {
        Row: {
          audience: string
          body: string
          created_at: string
          enabled: boolean
          id: string
          owner_id: string
          position: number
          scope_property_id: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          audience?: string
          body: string
          created_at?: string
          enabled?: boolean
          id?: string
          owner_id: string
          position?: number
          scope_property_id?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          audience?: string
          body?: string
          created_at?: string
          enabled?: boolean
          id?: string
          owner_id?: string
          position?: number
          scope_property_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "host_knowledge_scope_property_id_fkey"
            columns: ["scope_property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      host_whatsapp_config: {
        Row: {
          api_token_encrypted: string | null
          app_id: string | null
          created_at: string
          last_error: string | null
          last_verified_at: string | null
          owner_id: string
          provider: string
          sender_number: string | null
          service_plan_id: string | null
          status: string
          updated_at: string
          webhook_secret: string
        }
        ComputedFields: never
        Insert: {
          api_token_encrypted?: string | null
          app_id?: string | null
          created_at?: string
          last_error?: string | null
          last_verified_at?: string | null
          owner_id: string
          provider?: string
          sender_number?: string | null
          service_plan_id?: string | null
          status?: string
          updated_at?: string
          webhook_secret?: string
        }
        Update: {
          api_token_encrypted?: string | null
          app_id?: string | null
          created_at?: string
          last_error?: string | null
          last_verified_at?: string | null
          owner_id?: string
          provider?: string
          sender_number?: string | null
          service_plan_id?: string | null
          status?: string
          updated_at?: string
          webhook_secret?: string
        }
        Relationships: []
      }
      landing_leads: {
        Row: {
          challenge: string | null
          company: string | null
          created_at: string
          email: string
          id: string
          name: string
          properties_count: string | null
          source: string
          updated_at: string
          user_agent: string | null
          whatsapp: string | null
        }
        ComputedFields: never
        Insert: {
          challenge?: string | null
          company?: string | null
          created_at?: string
          email: string
          id?: string
          name: string
          properties_count?: string | null
          source?: string
          updated_at?: string
          user_agent?: string | null
          whatsapp?: string | null
        }
        Update: {
          challenge?: string | null
          company?: string | null
          created_at?: string
          email?: string
          id?: string
          name?: string
          properties_count?: string | null
          source?: string
          updated_at?: string
          user_agent?: string | null
          whatsapp?: string | null
        }
        Relationships: []
      }
      malvo_accounts: {
        Row: {
          account_owner_id: string
          balance: number | null
          balance_payload: Json | null
          balance_updated_at: string | null
          bank_data: Json | null
          created_at: string
          credit_data: Json | null
          currency_code: string | null
          id: string
          last_synced_at: string | null
          last_tx_sync_at: string | null
          malvo_account_id: string
          malvo_item_id: string
          marketing_name: string | null
          name: string | null
          number: string | null
          owner_name: string | null
          payload: NonNullable<Json>
          subtype: string | null
          tax_number: string | null
          type: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_owner_id: string
          balance?: number | null
          balance_payload?: Json | null
          balance_updated_at?: string | null
          bank_data?: Json | null
          created_at?: string
          credit_data?: Json | null
          currency_code?: string | null
          id?: string
          last_synced_at?: string | null
          last_tx_sync_at?: string | null
          malvo_account_id: string
          malvo_item_id: string
          marketing_name?: string | null
          name?: string | null
          number?: string | null
          owner_name?: string | null
          payload?: NonNullable<Json>
          subtype?: string | null
          tax_number?: string | null
          type?: string | null
          updated_at?: string
        }
        Update: {
          account_owner_id?: string
          balance?: number | null
          balance_payload?: Json | null
          balance_updated_at?: string | null
          bank_data?: Json | null
          created_at?: string
          credit_data?: Json | null
          currency_code?: string | null
          id?: string
          last_synced_at?: string | null
          last_tx_sync_at?: string | null
          malvo_account_id?: string
          malvo_item_id?: string
          marketing_name?: string | null
          name?: string | null
          number?: string | null
          owner_name?: string | null
          payload?: NonNullable<Json>
          subtype?: string | null
          tax_number?: string | null
          type?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      malvo_items: {
        Row: {
          account_owner_id: string
          connector_id: string | null
          connector_name: string | null
          consent_expires_at: string | null
          created_at: string
          deleted_at: string | null
          environment: string | null
          execution_status: string | null
          id: string
          identity: Json | null
          institution_type: string | null
          last_synced_at: string | null
          last_updated_at: string | null
          malvo_item_id: string
          next_auto_sync_at: string | null
          payload: NonNullable<Json>
          status: string | null
          status_detail: Json | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_owner_id: string
          connector_id?: string | null
          connector_name?: string | null
          consent_expires_at?: string | null
          created_at?: string
          deleted_at?: string | null
          environment?: string | null
          execution_status?: string | null
          id?: string
          identity?: Json | null
          institution_type?: string | null
          last_synced_at?: string | null
          last_updated_at?: string | null
          malvo_item_id: string
          next_auto_sync_at?: string | null
          payload?: NonNullable<Json>
          status?: string | null
          status_detail?: Json | null
          updated_at?: string
        }
        Update: {
          account_owner_id?: string
          connector_id?: string | null
          connector_name?: string | null
          consent_expires_at?: string | null
          created_at?: string
          deleted_at?: string | null
          environment?: string | null
          execution_status?: string | null
          id?: string
          identity?: Json | null
          institution_type?: string | null
          last_synced_at?: string | null
          last_updated_at?: string | null
          malvo_item_id?: string
          next_auto_sync_at?: string | null
          payload?: NonNullable<Json>
          status?: string | null
          status_detail?: Json | null
          updated_at?: string
        }
        Relationships: []
      }
      malvo_raw_records: {
        Row: {
          account_owner_id: string | null
          created_at: string
          entity_type: string
          id: string
          last_synced_at: string
          malvo_id: string
          malvo_item_id: string | null
          parent_id: string | null
          payload: NonNullable<Json>
          source: string
        }
        ComputedFields: never
        Insert: {
          account_owner_id?: string | null
          created_at?: string
          entity_type: string
          id?: string
          last_synced_at?: string
          malvo_id: string
          malvo_item_id?: string | null
          parent_id?: string | null
          payload: NonNullable<Json>
          source?: string
        }
        Update: {
          account_owner_id?: string | null
          created_at?: string
          entity_type?: string
          id?: string
          last_synced_at?: string
          malvo_id?: string
          malvo_item_id?: string | null
          parent_id?: string | null
          payload?: NonNullable<Json>
          source?: string
        }
        Relationships: []
      }
      malvo_transactions: {
        Row: {
          account_owner_id: string
          amount: number | null
          balance_after: number | null
          category: string | null
          category_id: string | null
          created_at: string
          credit_card_metadata: Json | null
          currency_code: string | null
          date: string | null
          deleted_at: string | null
          description: string | null
          description_raw: string | null
          id: string
          malvo_account_id: string
          malvo_created_at: string | null
          malvo_item_id: string | null
          malvo_transaction_id: string
          malvo_updated_at: string | null
          merchant: Json | null
          payload: NonNullable<Json>
          payment_data: Json | null
          provider_code: string | null
          provider_id: string | null
          status: string | null
          type: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_owner_id: string
          amount?: number | null
          balance_after?: number | null
          category?: string | null
          category_id?: string | null
          created_at?: string
          credit_card_metadata?: Json | null
          currency_code?: string | null
          date?: string | null
          deleted_at?: string | null
          description?: string | null
          description_raw?: string | null
          id?: string
          malvo_account_id: string
          malvo_created_at?: string | null
          malvo_item_id?: string | null
          malvo_transaction_id: string
          malvo_updated_at?: string | null
          merchant?: Json | null
          payload?: NonNullable<Json>
          payment_data?: Json | null
          provider_code?: string | null
          provider_id?: string | null
          status?: string | null
          type?: string | null
          updated_at?: string
        }
        Update: {
          account_owner_id?: string
          amount?: number | null
          balance_after?: number | null
          category?: string | null
          category_id?: string | null
          created_at?: string
          credit_card_metadata?: Json | null
          currency_code?: string | null
          date?: string | null
          deleted_at?: string | null
          description?: string | null
          description_raw?: string | null
          id?: string
          malvo_account_id?: string
          malvo_created_at?: string | null
          malvo_item_id?: string | null
          malvo_transaction_id?: string
          malvo_updated_at?: string | null
          merchant?: Json | null
          payload?: NonNullable<Json>
          payment_data?: Json | null
          provider_code?: string | null
          provider_id?: string | null
          status?: string | null
          type?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      malvo_webhook_events: {
        Row: {
          attempts: number
          client_user_id: string | null
          created_at: string
          event: string
          event_id: string
          id: string
          last_error: string | null
          malvo_item_id: string | null
          next_attempt_at: string
          payload: NonNullable<Json>
          processed_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          client_user_id?: string | null
          created_at?: string
          event: string
          event_id: string
          id?: string
          last_error?: string | null
          malvo_item_id?: string | null
          next_attempt_at?: string
          payload: NonNullable<Json>
          processed_at?: string | null
          status?: string
        }
        Update: {
          attempts?: number
          client_user_id?: string | null
          created_at?: string
          event?: string
          event_id?: string
          id?: string
          last_error?: string | null
          malvo_item_id?: string | null
          next_attempt_at?: string
          payload?: NonNullable<Json>
          processed_at?: string | null
          status?: string
        }
        Relationships: []
      }
      ops_push_log: {
        Row: {
          created_at: string
          dedupe_key: string
          id: string
          kind: string
          owner_id: string
          payload: Json | null
          sent_count: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dedupe_key: string
          id?: string
          kind: string
          owner_id: string
          payload?: Json | null
          sent_count?: number
        }
        Update: {
          created_at?: string
          dedupe_key?: string
          id?: string
          kind?: string
          owner_id?: string
          payload?: Json | null
          sent_count?: number
        }
        Relationships: []
      }
      owner_ledger_entries: {
        Row: {
          account_owner_id: string
          amount: number
          created_at: string
          created_by: string | null
          description: string
          direction: string
          due_date: string
          id: string
          paid_at: string | null
          property_id: string | null
          stakeholder_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_owner_id: string
          amount: number
          created_at?: string
          created_by?: string | null
          description: string
          direction: string
          due_date: string
          id?: string
          paid_at?: string | null
          property_id?: string | null
          stakeholder_id: string
          updated_at?: string
        }
        Update: {
          account_owner_id?: string
          amount?: number
          created_at?: string
          created_by?: string | null
          description?: string
          direction?: string
          due_date?: string
          id?: string
          paid_at?: string | null
          property_id?: string | null
          stakeholder_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "owner_ledger_entries_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "owner_ledger_entries_stakeholder_id_fkey"
            columns: ["stakeholder_id"]
            isOneToOne: false
            referencedRelation: "property_owners"
            referencedColumns: ["id"]
          },
        ]
      }
      owner_loose_documents: {
        Row: {
          account_owner_id: string
          created_at: string
          created_by: string | null
          id: string
          name: string
          size_bytes: number | null
          stakeholder_id: string
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          account_owner_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          size_bytes?: number | null
          stakeholder_id: string
          storage_path: string
        }
        Update: {
          account_owner_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          size_bytes?: number | null
          stakeholder_id?: string
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "owner_loose_documents_stakeholder_id_fkey"
            columns: ["stakeholder_id"]
            isOneToOne: false
            referencedRelation: "property_owners"
            referencedColumns: ["id"]
          },
        ]
      }
      permission_assignments: {
        Row: {
          access_level: Database["public"]["Enums"]["permission_access_level"]
          created_at: string
          created_by: string | null
          id: string
          permission_node_id: string
          scope_id: string | null
          scope_type: Database["public"]["Enums"]["permission_scope_type"]
          tenant_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          access_level?: Database["public"]["Enums"]["permission_access_level"]
          created_at?: string
          created_by?: string | null
          id?: string
          permission_node_id: string
          scope_id?: string | null
          scope_type?: Database["public"]["Enums"]["permission_scope_type"]
          tenant_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          access_level?: Database["public"]["Enums"]["permission_access_level"]
          created_at?: string
          created_by?: string | null
          id?: string
          permission_node_id?: string
          scope_id?: string | null
          scope_type?: Database["public"]["Enums"]["permission_scope_type"]
          tenant_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "permission_assignments_permission_node_id_fkey"
            columns: ["permission_node_id"]
            isOneToOne: false
            referencedRelation: "permission_nodes"
            referencedColumns: ["id"]
          },
        ]
      }
      permission_audit: {
        Row: {
          action: string
          actor_id: string | null
          actor_name: string | null
          created_at: string
          id: string
          metadata: Json | null
          new_access_level:
            | Database["public"]["Enums"]["permission_access_level"]
            | null
          permission_node_id: string | null
          previous_access_level:
            | Database["public"]["Enums"]["permission_access_level"]
            | null
          scope_id: string | null
          scope_type:
            | Database["public"]["Enums"]["permission_scope_type"]
            | null
          target_user_id: string | null
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          action?: string
          actor_id?: string | null
          actor_name?: string | null
          created_at?: string
          id?: string
          metadata?: Json | null
          new_access_level?:
            | Database["public"]["Enums"]["permission_access_level"]
            | null
          permission_node_id?: string | null
          previous_access_level?:
            | Database["public"]["Enums"]["permission_access_level"]
            | null
          scope_id?: string | null
          scope_type?:
            | Database["public"]["Enums"]["permission_scope_type"]
            | null
          target_user_id?: string | null
          tenant_id: string
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_name?: string | null
          created_at?: string
          id?: string
          metadata?: Json | null
          new_access_level?:
            | Database["public"]["Enums"]["permission_access_level"]
            | null
          permission_node_id?: string | null
          previous_access_level?:
            | Database["public"]["Enums"]["permission_access_level"]
            | null
          scope_id?: string | null
          scope_type?:
            | Database["public"]["Enums"]["permission_scope_type"]
            | null
          target_user_id?: string | null
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "permission_audit_permission_node_id_fkey"
            columns: ["permission_node_id"]
            isOneToOne: false
            referencedRelation: "permission_nodes"
            referencedColumns: ["id"]
          },
        ]
      }
      permission_migration_status: {
        Row: {
          activated_at: string | null
          activated_by: string | null
          created_at: string
          id: string
          notes: string | null
          status: Database["public"]["Enums"]["permission_migration_mode"]
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          activated_at?: string | null
          activated_by?: string | null
          created_at?: string
          id?: string
          notes?: string | null
          status?: Database["public"]["Enums"]["permission_migration_mode"]
          tenant_id: string
          updated_at?: string
        }
        Update: {
          activated_at?: string | null
          activated_by?: string | null
          created_at?: string
          id?: string
          notes?: string | null
          status?: Database["public"]["Enums"]["permission_migration_mode"]
          tenant_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      permission_node_slug_history: {
        Row: {
          created_at: string
          id: string
          new_slug: string
          old_slug: string
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          new_slug: string
          old_slug: string
          reason?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          new_slug?: string
          old_slug?: string
          reason?: string | null
        }
        Relationships: []
      }
      permission_nodes: {
        Row: {
          active: boolean
          created_at: string
          deactivated_at: string | null
          deprecated: boolean
          description: string | null
          display_order: number
          feature: string | null
          icon: string | null
          id: string
          is_hidden: boolean
          is_permissionable: boolean
          is_system: boolean
          label: string | null
          last_synced_at: string | null
          max_access_level: Database["public"]["Enums"]["permission_access_level"]
          name: string
          order: number
          parent_id: string | null
          route: string | null
          slug: string
          source: string | null
          type: Database["public"]["Enums"]["permission_node_type"]
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          deactivated_at?: string | null
          deprecated?: boolean
          description?: string | null
          display_order?: number
          feature?: string | null
          icon?: string | null
          id?: string
          is_hidden?: boolean
          is_permissionable?: boolean
          is_system?: boolean
          label?: string | null
          last_synced_at?: string | null
          max_access_level?: Database["public"]["Enums"]["permission_access_level"]
          name: string
          order?: number
          parent_id?: string | null
          route?: string | null
          slug: string
          source?: string | null
          type: Database["public"]["Enums"]["permission_node_type"]
          updated_at?: string
          version?: number
        }
        Update: {
          active?: boolean
          created_at?: string
          deactivated_at?: string | null
          deprecated?: boolean
          description?: string | null
          display_order?: number
          feature?: string | null
          icon?: string | null
          id?: string
          is_hidden?: boolean
          is_permissionable?: boolean
          is_system?: boolean
          label?: string | null
          last_synced_at?: string | null
          max_access_level?: Database["public"]["Enums"]["permission_access_level"]
          name?: string
          order?: number
          parent_id?: string | null
          route?: string | null
          slug?: string
          source?: string | null
          type?: Database["public"]["Enums"]["permission_node_type"]
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "permission_nodes_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "permission_nodes"
            referencedColumns: ["id"]
          },
        ]
      }
      permission_sync_runs: {
        Row: {
          created_at: string
          created_count: number
          deactivated_count: number
          errors: NonNullable<Json>
          finished_at: string | null
          id: string
          started_at: string
          status: string
          total_nodes: number
          triggered_by: string | null
          updated_count: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_count?: number
          deactivated_count?: number
          errors?: NonNullable<Json>
          finished_at?: string | null
          id?: string
          started_at?: string
          status?: string
          total_nodes?: number
          triggered_by?: string | null
          updated_count?: number
        }
        Update: {
          created_at?: string
          created_count?: number
          deactivated_count?: number
          errors?: NonNullable<Json>
          finished_at?: string | null
          id?: string
          started_at?: string
          status?: string
          total_nodes?: number
          triggered_by?: string | null
          updated_count?: number
        }
        Relationships: []
      }
      poi_categories: {
        Row: {
          created_at: string
          description: string | null
          display_order: number
          id: string
          is_protected: boolean
          label: string
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          display_order?: number
          id?: string
          is_protected?: boolean
          label: string
          slug: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          display_order?: number
          id?: string
          is_protected?: boolean
          label?: string
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      poi_engagement_events: {
        Row: {
          anon_id: string
          created_at: string
          event_type: string
          id: string
          poi_key: string
          poi_type: string
          property_id: string
        }
        ComputedFields: never
        Insert: {
          anon_id: string
          created_at?: string
          event_type: string
          id?: string
          poi_key: string
          poi_type: string
          property_id: string
        }
        Update: {
          anon_id?: string
          created_at?: string
          event_type?: string
          id?: string
          poi_key?: string
          poi_type?: string
          property_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "poi_engagement_events_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      poi_tags: {
        Row: {
          accepted_primary_types: string[]
          category_id: string
          created_at: string
          display_order: number
          id: string
          is_protected: boolean
          label: string
          min_reviews: number
          places_types: string[]
          query_variants: string[]
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accepted_primary_types?: string[]
          category_id: string
          created_at?: string
          display_order?: number
          id?: string
          is_protected?: boolean
          label: string
          min_reviews?: number
          places_types?: string[]
          query_variants?: string[]
          slug: string
          updated_at?: string
        }
        Update: {
          accepted_primary_types?: string[]
          category_id?: string
          created_at?: string
          display_order?: number
          id?: string
          is_protected?: boolean
          label?: string
          min_reviews?: number
          places_types?: string[]
          query_variants?: string[]
          slug?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "poi_tags_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "poi_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          assistant_auto_confirm: boolean
          avatar_url: string | null
          birth_date: string | null
          cpf: string | null
          created_at: string
          etiqueta_options: string[]
          full_name: string | null
          id: string
          job_title: string | null
          onboarding_completed_at: string | null
          phone: string | null
          phone_country: string | null
          trade_name: string | null
        }
        ComputedFields: never
        Insert: {
          assistant_auto_confirm?: boolean
          avatar_url?: string | null
          birth_date?: string | null
          cpf?: string | null
          created_at?: string
          etiqueta_options?: string[]
          full_name?: string | null
          id: string
          job_title?: string | null
          onboarding_completed_at?: string | null
          phone?: string | null
          phone_country?: string | null
          trade_name?: string | null
        }
        Update: {
          assistant_auto_confirm?: boolean
          avatar_url?: string | null
          birth_date?: string | null
          cpf?: string | null
          created_at?: string
          etiqueta_options?: string[]
          full_name?: string | null
          id?: string
          job_title?: string | null
          onboarding_completed_at?: string | null
          phone?: string | null
          phone_country?: string | null
          trade_name?: string | null
        }
        Relationships: []
      }
      properties: {
        Row: {
          access_codes_pin: string | null
          access_mode: Database["public"]["Enums"]["access_mode"]
          address: string | null
          address_note: string | null
          ai_evaluation_target: boolean
          airbnb_amenities: NonNullable<Json>
          airbnb_bathroom_count: number | null
          airbnb_bed_count: number | null
          airbnb_bedroom_count: number | null
          airbnb_cancellation_category: string | null
          airbnb_cancellation_policy: string | null
          airbnb_description_full: string | null
          airbnb_guest_count: number | null
          airbnb_house_rules: string | null
          airbnb_ical_last_error: string | null
          airbnb_ical_last_sync_at: string | null
          airbnb_ical_url: string | null
          airbnb_ical_url_2: string | null
          airbnb_instant_booking: boolean | null
          airbnb_listing_last_error: string | null
          airbnb_listing_last_sync_note: string | null
          airbnb_listing_last_synced_at: string | null
          airbnb_listing_url: string | null
          airbnb_rating: number | null
          airbnb_rooms_beds: NonNullable<Json>
          airbnb_safety_info: string | null
          apartment_floor: string | null
          apartment_number: string | null
          archived_at: string | null
          brand_logo_url: string | null
          brand_name: string | null
          checkin_instructions: string | null
          checkin_media: NonNullable<Json>
          checkin_note: string | null
          checkin_time: string | null
          checkin_time_max: string | null
          checkout_instructions: string | null
          checkout_note: string | null
          checkout_time: string | null
          checkout_time_min: string | null
          city: string | null
          cleaning_duration_full_minutes: number | null
          cleaning_duration_minutes: number | null
          cleaning_duration_normal_minutes: number | null
          cleaning_price_full_cents: number | null
          cleaning_price_normal_cents: number | null
          collect_arrival_time: string
          collect_document: string
          collect_vehicles: string
          country: string | null
          created_at: string
          default_language: Database["public"]["Enums"]["guide_language"]
          document_scope: string
          gallery_images: string[]
          garage_maps_url: string | null
          gate_code: string | null
          gate_instructions: string | null
          gate_label: string | null
          gate_media: NonNullable<Json>
          gate_video_url: string | null
          guide_created: boolean
          guide_theme: string
          has_elevator: boolean | null
          hero_image_url: string | null
          host_name: string | null
          host_phone: string | null
          house_rules: string | null
          id: string
          in_condominium: boolean
          lat: number | null
          lng: number | null
          lock_code: string | null
          lock_instructions: string | null
          lock_label: string | null
          lock_media: NonNullable<Json>
          lock_video_url: string | null
          maps_url: string | null
          marketplace_links: NonNullable<Json>
          name: string
          owner_contact_id: string | null
          owner_id: string
          parking_spots: string[]
          pin_code: string | null
          pin_expires_at: string | null
          portaria_email: string | null
          property_type_id: string | null
          published: boolean
          require_access_gate: boolean
          short_description: string | null
          sigma_pack_activated_at: string | null
          sigma_pack_city_key: string | null
          sigma_pack_snapshot: Json | null
          slug: string
          state: string | null
          sync_dismissed_at: string | null
          tagline: string | null
          theme_images: NonNullable<Json>
          updated_at: string
          vehicles_max: number
          wifi_password: string | null
          wifi_ssid: string | null
        }
        ComputedFields: never
        Insert: {
          access_codes_pin?: string | null
          access_mode?: Database["public"]["Enums"]["access_mode"]
          address?: string | null
          address_note?: string | null
          ai_evaluation_target?: boolean
          airbnb_amenities?: NonNullable<Json>
          airbnb_bathroom_count?: number | null
          airbnb_bed_count?: number | null
          airbnb_bedroom_count?: number | null
          airbnb_cancellation_category?: string | null
          airbnb_cancellation_policy?: string | null
          airbnb_description_full?: string | null
          airbnb_guest_count?: number | null
          airbnb_house_rules?: string | null
          airbnb_ical_last_error?: string | null
          airbnb_ical_last_sync_at?: string | null
          airbnb_ical_url?: string | null
          airbnb_ical_url_2?: string | null
          airbnb_instant_booking?: boolean | null
          airbnb_listing_last_error?: string | null
          airbnb_listing_last_sync_note?: string | null
          airbnb_listing_last_synced_at?: string | null
          airbnb_listing_url?: string | null
          airbnb_rating?: number | null
          airbnb_rooms_beds?: NonNullable<Json>
          airbnb_safety_info?: string | null
          apartment_floor?: string | null
          apartment_number?: string | null
          archived_at?: string | null
          brand_logo_url?: string | null
          brand_name?: string | null
          checkin_instructions?: string | null
          checkin_media?: NonNullable<Json>
          checkin_note?: string | null
          checkin_time?: string | null
          checkin_time_max?: string | null
          checkout_instructions?: string | null
          checkout_note?: string | null
          checkout_time?: string | null
          checkout_time_min?: string | null
          city?: string | null
          cleaning_duration_full_minutes?: number | null
          cleaning_duration_minutes?: number | null
          cleaning_duration_normal_minutes?: number | null
          cleaning_price_full_cents?: number | null
          cleaning_price_normal_cents?: number | null
          collect_arrival_time?: string
          collect_document?: string
          collect_vehicles?: string
          country?: string | null
          created_at?: string
          default_language?: Database["public"]["Enums"]["guide_language"]
          document_scope?: string
          gallery_images?: string[]
          garage_maps_url?: string | null
          gate_code?: string | null
          gate_instructions?: string | null
          gate_label?: string | null
          gate_media?: NonNullable<Json>
          gate_video_url?: string | null
          guide_created?: boolean
          guide_theme?: string
          has_elevator?: boolean | null
          hero_image_url?: string | null
          host_name?: string | null
          host_phone?: string | null
          house_rules?: string | null
          id?: string
          in_condominium?: boolean
          lat?: number | null
          lng?: number | null
          lock_code?: string | null
          lock_instructions?: string | null
          lock_label?: string | null
          lock_media?: NonNullable<Json>
          lock_video_url?: string | null
          maps_url?: string | null
          marketplace_links?: NonNullable<Json>
          name: string
          owner_contact_id?: string | null
          owner_id: string
          parking_spots?: string[]
          pin_code?: string | null
          pin_expires_at?: string | null
          portaria_email?: string | null
          property_type_id?: string | null
          published?: boolean
          require_access_gate?: boolean
          short_description?: string | null
          sigma_pack_activated_at?: string | null
          sigma_pack_city_key?: string | null
          sigma_pack_snapshot?: Json | null
          slug: string
          state?: string | null
          sync_dismissed_at?: string | null
          tagline?: string | null
          theme_images?: NonNullable<Json>
          updated_at?: string
          vehicles_max?: number
          wifi_password?: string | null
          wifi_ssid?: string | null
        }
        Update: {
          access_codes_pin?: string | null
          access_mode?: Database["public"]["Enums"]["access_mode"]
          address?: string | null
          address_note?: string | null
          ai_evaluation_target?: boolean
          airbnb_amenities?: NonNullable<Json>
          airbnb_bathroom_count?: number | null
          airbnb_bed_count?: number | null
          airbnb_bedroom_count?: number | null
          airbnb_cancellation_category?: string | null
          airbnb_cancellation_policy?: string | null
          airbnb_description_full?: string | null
          airbnb_guest_count?: number | null
          airbnb_house_rules?: string | null
          airbnb_ical_last_error?: string | null
          airbnb_ical_last_sync_at?: string | null
          airbnb_ical_url?: string | null
          airbnb_ical_url_2?: string | null
          airbnb_instant_booking?: boolean | null
          airbnb_listing_last_error?: string | null
          airbnb_listing_last_sync_note?: string | null
          airbnb_listing_last_synced_at?: string | null
          airbnb_listing_url?: string | null
          airbnb_rating?: number | null
          airbnb_rooms_beds?: NonNullable<Json>
          airbnb_safety_info?: string | null
          apartment_floor?: string | null
          apartment_number?: string | null
          archived_at?: string | null
          brand_logo_url?: string | null
          brand_name?: string | null
          checkin_instructions?: string | null
          checkin_media?: NonNullable<Json>
          checkin_note?: string | null
          checkin_time?: string | null
          checkin_time_max?: string | null
          checkout_instructions?: string | null
          checkout_note?: string | null
          checkout_time?: string | null
          checkout_time_min?: string | null
          city?: string | null
          cleaning_duration_full_minutes?: number | null
          cleaning_duration_minutes?: number | null
          cleaning_duration_normal_minutes?: number | null
          cleaning_price_full_cents?: number | null
          cleaning_price_normal_cents?: number | null
          collect_arrival_time?: string
          collect_document?: string
          collect_vehicles?: string
          country?: string | null
          created_at?: string
          default_language?: Database["public"]["Enums"]["guide_language"]
          document_scope?: string
          gallery_images?: string[]
          garage_maps_url?: string | null
          gate_code?: string | null
          gate_instructions?: string | null
          gate_label?: string | null
          gate_media?: NonNullable<Json>
          gate_video_url?: string | null
          guide_created?: boolean
          guide_theme?: string
          has_elevator?: boolean | null
          hero_image_url?: string | null
          host_name?: string | null
          host_phone?: string | null
          house_rules?: string | null
          id?: string
          in_condominium?: boolean
          lat?: number | null
          lng?: number | null
          lock_code?: string | null
          lock_instructions?: string | null
          lock_label?: string | null
          lock_media?: NonNullable<Json>
          lock_video_url?: string | null
          maps_url?: string | null
          marketplace_links?: NonNullable<Json>
          name?: string
          owner_contact_id?: string | null
          owner_id?: string
          parking_spots?: string[]
          pin_code?: string | null
          pin_expires_at?: string | null
          portaria_email?: string | null
          property_type_id?: string | null
          published?: boolean
          require_access_gate?: boolean
          short_description?: string | null
          sigma_pack_activated_at?: string | null
          sigma_pack_city_key?: string | null
          sigma_pack_snapshot?: Json | null
          slug?: string
          state?: string | null
          sync_dismissed_at?: string | null
          tagline?: string | null
          theme_images?: NonNullable<Json>
          updated_at?: string
          vehicles_max?: number
          wifi_password?: string | null
          wifi_ssid?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "properties_owner_contact_id_fkey"
            columns: ["owner_contact_id"]
            isOneToOne: false
            referencedRelation: "property_owners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "properties_property_type_id_fkey"
            columns: ["property_type_id"]
            isOneToOne: false
            referencedRelation: "property_types"
            referencedColumns: ["id"]
          },
        ]
      }
      property_assignments: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          property_id: string
          status: string
          tenant_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          property_id: string
          status?: string
          tenant_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          property_id?: string
          status?: string
          tenant_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "property_assignments_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      property_chat_conversations: {
        Row: {
          ai_paused: boolean
          ai_reply_ctx: Json | null
          ai_reply_due_at: string | null
          assigned_to: string | null
          claim_requested_at: string | null
          claim_requested_by: string | null
          created_at: string
          guest_name: string | null
          guest_session_id: string
          handoff_at: string | null
          handoff_escalated_at: string | null
          handoff_reason: string | null
          handoff_reminded_at: string | null
          handoff_urgency: string | null
          id: string
          last_guest_followup_at: string | null
          last_message_at: string
          last_reminder_at: string | null
          paused_until: string | null
          property_id: string
          reservation_id: string | null
          resolved_at: string | null
          status: Database["public"]["Enums"]["chat_conversation_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ai_paused?: boolean
          ai_reply_ctx?: Json | null
          ai_reply_due_at?: string | null
          assigned_to?: string | null
          claim_requested_at?: string | null
          claim_requested_by?: string | null
          created_at?: string
          guest_name?: string | null
          guest_session_id: string
          handoff_at?: string | null
          handoff_escalated_at?: string | null
          handoff_reason?: string | null
          handoff_reminded_at?: string | null
          handoff_urgency?: string | null
          id?: string
          last_guest_followup_at?: string | null
          last_message_at?: string
          last_reminder_at?: string | null
          paused_until?: string | null
          property_id: string
          reservation_id?: string | null
          resolved_at?: string | null
          status?: Database["public"]["Enums"]["chat_conversation_status"]
          updated_at?: string
        }
        Update: {
          ai_paused?: boolean
          ai_reply_ctx?: Json | null
          ai_reply_due_at?: string | null
          assigned_to?: string | null
          claim_requested_at?: string | null
          claim_requested_by?: string | null
          created_at?: string
          guest_name?: string | null
          guest_session_id?: string
          handoff_at?: string | null
          handoff_escalated_at?: string | null
          handoff_reason?: string | null
          handoff_reminded_at?: string | null
          handoff_urgency?: string | null
          id?: string
          last_guest_followup_at?: string | null
          last_message_at?: string
          last_reminder_at?: string | null
          paused_until?: string | null
          property_id?: string
          reservation_id?: string | null
          resolved_at?: string | null
          status?: Database["public"]["Enums"]["chat_conversation_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "property_chat_conversations_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      property_chat_messages: {
        Row: {
          ai_cost_usd: number | null
          ai_models: Json | null
          ai_tokens_in: number | null
          ai_tokens_out: number | null
          attachment_duration_ms: number | null
          attachment_mime: string | null
          attachment_name: string | null
          attachment_path: string | null
          attachment_size_bytes: number | null
          attachment_transcript: string | null
          attachment_type: string | null
          channel: string
          content: string
          conversation_id: string
          created_at: string
          delivery_status: string | null
          edited_at: string | null
          external_id: string | null
          guide_context: Json | null
          id: string
          is_internal_note: boolean
          role: string
          sender_type: Database["public"]["Enums"]["chat_sender_type"]
          sender_user_id: string | null
          sent_via_number: string | null
        }
        ComputedFields: never
        Insert: {
          ai_cost_usd?: number | null
          ai_models?: Json | null
          ai_tokens_in?: number | null
          ai_tokens_out?: number | null
          attachment_duration_ms?: number | null
          attachment_mime?: string | null
          attachment_name?: string | null
          attachment_path?: string | null
          attachment_size_bytes?: number | null
          attachment_transcript?: string | null
          attachment_type?: string | null
          channel?: string
          content: string
          conversation_id: string
          created_at?: string
          delivery_status?: string | null
          edited_at?: string | null
          external_id?: string | null
          guide_context?: Json | null
          id?: string
          is_internal_note?: boolean
          role: string
          sender_type?: Database["public"]["Enums"]["chat_sender_type"]
          sender_user_id?: string | null
          sent_via_number?: string | null
        }
        Update: {
          ai_cost_usd?: number | null
          ai_models?: Json | null
          ai_tokens_in?: number | null
          ai_tokens_out?: number | null
          attachment_duration_ms?: number | null
          attachment_mime?: string | null
          attachment_name?: string | null
          attachment_path?: string | null
          attachment_size_bytes?: number | null
          attachment_transcript?: string | null
          attachment_type?: string | null
          channel?: string
          content?: string
          conversation_id?: string
          created_at?: string
          delivery_status?: string | null
          edited_at?: string | null
          external_id?: string | null
          guide_context?: Json | null
          id?: string
          is_internal_note?: boolean
          role?: string
          sender_type?: Database["public"]["Enums"]["chat_sender_type"]
          sender_user_id?: string | null
          sent_via_number?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "property_chat_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "property_chat_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      property_checkout_items: {
        Row: {
          id: string
          label: string
          position: number
          property_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          label: string
          position?: number
          property_id: string
        }
        Update: {
          id?: string
          label?: string
          position?: number
          property_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "property_checkout_items_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      property_daily_tips: {
        Row: {
          content: NonNullable<Json>
          created_at: string
          date: string
          id: string
          property_id: string
        }
        ComputedFields: never
        Insert: {
          content: NonNullable<Json>
          created_at?: string
          date: string
          id?: string
          property_id: string
        }
        Update: {
          content?: NonNullable<Json>
          created_at?: string
          date?: string
          id?: string
          property_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "property_daily_tips_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      property_details: {
        Row: {
          content: string
          created_at: string
          id: string
          images: NonNullable<Json>
          owner_id: string
          position: number
          property_id: string
          source: string
          title: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          content?: string
          created_at?: string
          id?: string
          images?: NonNullable<Json>
          owner_id: string
          position?: number
          property_id: string
          source?: string
          title?: string | null
          updated_at?: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          images?: NonNullable<Json>
          owner_id?: string
          position?: number
          property_id?: string
          source?: string
          title?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "property_details_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      property_emergency_contacts: {
        Row: {
          id: string
          label: string
          number: string
          position: number
          property_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          label: string
          number: string
          position?: number
          property_id: string
        }
        Update: {
          id?: string
          label?: string
          number?: string
          position?: number
          property_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "property_emergency_contacts_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      property_faqs: {
        Row: {
          answer: string
          id: string
          position: number
          property_id: string
          question: string
          tags: string[]
        }
        ComputedFields: never
        Insert: {
          answer: string
          id?: string
          position?: number
          property_id: string
          question: string
          tags?: string[]
        }
        Update: {
          answer?: string
          id?: string
          position?: number
          property_id?: string
          question?: string
          tags?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "property_faqs_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      property_listing_raw_data: {
        Row: {
          ai_daily_cost_limit_usd: number | null
          airbnb_ai_enabled: boolean
          airbnb_ai_toggled_at: string | null
          airbnb_ai_toggled_by: string | null
          airbnb_listing_id: string
          channex_channel_id: string | null
          channex_property_id: string | null
          channex_rate_plan_id: string | null
          channex_room_type_id: string | null
          chat_pending_at: string | null
          chat_pending_error: string | null
          created_at: string
          id: string
          listing_meta: NonNullable<Json>
          normalized: NonNullable<Json>
          not_found_at: string | null
          owner_id: string
          paused_reason: string | null
          property_id: string
          raw_settings: NonNullable<Json>
          source: string
          sync_paused_at: string | null
          synced_at: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ai_daily_cost_limit_usd?: number | null
          airbnb_ai_enabled?: boolean
          airbnb_ai_toggled_at?: string | null
          airbnb_ai_toggled_by?: string | null
          airbnb_listing_id: string
          channex_channel_id?: string | null
          channex_property_id?: string | null
          channex_rate_plan_id?: string | null
          channex_room_type_id?: string | null
          chat_pending_at?: string | null
          chat_pending_error?: string | null
          created_at?: string
          id?: string
          listing_meta?: NonNullable<Json>
          normalized?: NonNullable<Json>
          not_found_at?: string | null
          owner_id: string
          paused_reason?: string | null
          property_id: string
          raw_settings?: NonNullable<Json>
          source?: string
          sync_paused_at?: string | null
          synced_at?: string
          updated_at?: string
        }
        Update: {
          ai_daily_cost_limit_usd?: number | null
          airbnb_ai_enabled?: boolean
          airbnb_ai_toggled_at?: string | null
          airbnb_ai_toggled_by?: string | null
          airbnb_listing_id?: string
          channex_channel_id?: string | null
          channex_property_id?: string | null
          channex_rate_plan_id?: string | null
          channex_room_type_id?: string | null
          chat_pending_at?: string | null
          chat_pending_error?: string | null
          created_at?: string
          id?: string
          listing_meta?: NonNullable<Json>
          normalized?: NonNullable<Json>
          not_found_at?: string | null
          owner_id?: string
          paused_reason?: string | null
          property_id?: string
          raw_settings?: NonNullable<Json>
          source?: string
          sync_paused_at?: string | null
          synced_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "property_listing_raw_data_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: true
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      property_manual_items: {
        Row: {
          body: string | null
          created_at: string
          description: string | null
          id: string
          images: string[]
          position: number
          property_id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          description?: string | null
          id?: string
          images?: string[]
          position?: number
          property_id: string
          title: string
        }
        Update: {
          body?: string | null
          created_at?: string
          description?: string | null
          id?: string
          images?: string[]
          position?: number
          property_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "property_manual_items_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      property_owners: {
        Row: {
          account_owner_id: string
          address: string | null
          birth_date: string | null
          cep: string | null
          city: string | null
          company: Json | null
          contract_end: string | null
          contract_start: string | null
          created_at: string
          created_by: string | null
          created_via: string
          district: string | null
          doc: string | null
          doc_type: string
          email: string | null
          id: string
          is_company: boolean
          name: string
          notes: string | null
          person_type: string
          phone: string | null
          phone_country: string | null
          state: string | null
          status: string
          status_changed_at: string | null
          trade_name: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_owner_id: string
          address?: string | null
          birth_date?: string | null
          cep?: string | null
          city?: string | null
          company?: Json | null
          contract_end?: string | null
          contract_start?: string | null
          created_at?: string
          created_by?: string | null
          created_via?: string
          district?: string | null
          doc?: string | null
          doc_type?: string
          email?: string | null
          id?: string
          is_company?: boolean
          name: string
          notes?: string | null
          person_type?: string
          phone?: string | null
          phone_country?: string | null
          state?: string | null
          status?: string
          status_changed_at?: string | null
          trade_name?: string | null
          updated_at?: string
        }
        Update: {
          account_owner_id?: string
          address?: string | null
          birth_date?: string | null
          cep?: string | null
          city?: string | null
          company?: Json | null
          contract_end?: string | null
          contract_start?: string | null
          created_at?: string
          created_by?: string | null
          created_via?: string
          district?: string | null
          doc?: string | null
          doc_type?: string
          email?: string | null
          id?: string
          is_company?: boolean
          name?: string
          notes?: string | null
          person_type?: string
          phone?: string | null
          phone_country?: string | null
          state?: string | null
          status?: string
          status_changed_at?: string | null
          trade_name?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      property_playbook_entries: {
        Row: {
          created_at: string
          created_by: string | null
          custom_audience: string | null
          custom_label: string | null
          field_key: string
          id: string
          note: string | null
          property_id: string
          section_num: number | null
          updated_at: string
          value: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          custom_audience?: string | null
          custom_label?: string | null
          field_key: string
          id?: string
          note?: string | null
          property_id: string
          section_num?: number | null
          updated_at?: string
          value?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          custom_audience?: string | null
          custom_label?: string | null
          field_key?: string
          id?: string
          note?: string | null
          property_id?: string
          section_num?: number | null
          updated_at?: string
          value?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "property_playbook_entries_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      property_providers: {
        Row: {
          account_owner_id: string
          created_at: string
          created_by: string | null
          id: string
          property_id: string
          provider_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_owner_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          property_id: string
          provider_id: string
          updated_at?: string
        }
        Update: {
          account_owner_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          property_id?: string
          provider_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "property_providers_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "property_providers_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "service_providers"
            referencedColumns: ["id"]
          },
        ]
      }
      property_rec_exclusions: {
        Row: {
          excluded_at: string
          place_id: string
          property_id: string
          scope: string
        }
        ComputedFields: never
        Insert: {
          excluded_at?: string
          place_id: string
          property_id: string
          scope?: string
        }
        Update: {
          excluded_at?: string
          place_id?: string
          property_id?: string
          scope?: string
        }
        Relationships: [
          {
            foreignKeyName: "property_rec_exclusions_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      property_recommendations: {
        Row: {
          category: string | null
          created_at: string
          distance_kind: string | null
          distance_meters: number | null
          distance_text: string | null
          drive_minutes: number | null
          id: string
          image_url: string | null
          last_synced_at: string | null
          maps_url: string | null
          name: string
          note: string | null
          opening_hours: string[] | null
          place_id: string | null
          position: number
          property_id: string
          rating: number | null
          scope: Database["public"]["Enums"]["rec_scope"]
          type: Database["public"]["Enums"]["rec_type"]
          user_ratings_total: number | null
          walk_minutes: number | null
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string
          distance_kind?: string | null
          distance_meters?: number | null
          distance_text?: string | null
          drive_minutes?: number | null
          id?: string
          image_url?: string | null
          last_synced_at?: string | null
          maps_url?: string | null
          name: string
          note?: string | null
          opening_hours?: string[] | null
          place_id?: string | null
          position?: number
          property_id: string
          rating?: number | null
          scope: Database["public"]["Enums"]["rec_scope"]
          type: Database["public"]["Enums"]["rec_type"]
          user_ratings_total?: number | null
          walk_minutes?: number | null
        }
        Update: {
          category?: string | null
          created_at?: string
          distance_kind?: string | null
          distance_meters?: number | null
          distance_text?: string | null
          drive_minutes?: number | null
          id?: string
          image_url?: string | null
          last_synced_at?: string | null
          maps_url?: string | null
          name?: string
          note?: string | null
          opening_hours?: string[] | null
          place_id?: string | null
          position?: number
          property_id?: string
          rating?: number | null
          scope?: Database["public"]["Enums"]["rec_scope"]
          type?: Database["public"]["Enums"]["rec_type"]
          user_ratings_total?: number | null
          walk_minutes?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "property_recommendations_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      property_reservations: {
        Row: {
          amount: number | null
          booking_modality: string | null
          cancellation_policy_category: string | null
          cancellation_policy_id: string | null
          channel_host_fee: number | null
          checkin_date: string
          checkout_date: string
          cleaning_fee: number | null
          cohost_payout: number | null
          created_at: string
          currency: string | null
          daily_rates: Json | null
          external_uid: string
          feed_index: number
          financial_breakdown: Json | null
          guest_contacts: NonNullable<Json>
          guest_hint: string | null
          host_net_payout: number | null
          id: string
          is_humanitarian_stay: boolean
          is_non_refundable: boolean
          listing_base_price: number | null
          net_total: number | null
          occupancy: Json | null
          ota_commission: number | null
          ota_name: string | null
          ota_reservation: Json | null
          ota_reservation_at: string | null
          ota_reservation_facts: Json | null
          ota_reservation_restricted: Json | null
          ota_reviews: Json | null
          payment_collect: string | null
          payment_type: string | null
          property_id: string
          raw_payload: Json | null
          raw_summary: string | null
          reservation_url: string | null
          source: string
          status: string
          synced_at: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          booking_modality?: string | null
          cancellation_policy_category?: string | null
          cancellation_policy_id?: string | null
          channel_host_fee?: number | null
          checkin_date: string
          checkout_date: string
          cleaning_fee?: number | null
          cohost_payout?: number | null
          created_at?: string
          currency?: string | null
          daily_rates?: Json | null
          external_uid: string
          feed_index?: number
          financial_breakdown?: Json | null
          guest_contacts?: NonNullable<Json>
          guest_hint?: string | null
          host_net_payout?: number | null
          id?: string
          is_humanitarian_stay?: boolean
          is_non_refundable?: boolean
          listing_base_price?: number | null
          net_total?: number | null
          occupancy?: Json | null
          ota_commission?: number | null
          ota_name?: string | null
          ota_reservation?: Json | null
          ota_reservation_at?: string | null
          ota_reservation_facts?: Json | null
          ota_reservation_restricted?: Json | null
          ota_reviews?: Json | null
          payment_collect?: string | null
          payment_type?: string | null
          property_id: string
          raw_payload?: Json | null
          raw_summary?: string | null
          reservation_url?: string | null
          source?: string
          status?: string
          synced_at?: string
          updated_at?: string
        }
        Update: {
          amount?: number | null
          booking_modality?: string | null
          cancellation_policy_category?: string | null
          cancellation_policy_id?: string | null
          channel_host_fee?: number | null
          checkin_date?: string
          checkout_date?: string
          cleaning_fee?: number | null
          cohost_payout?: number | null
          created_at?: string
          currency?: string | null
          daily_rates?: Json | null
          external_uid?: string
          feed_index?: number
          financial_breakdown?: Json | null
          guest_contacts?: NonNullable<Json>
          guest_hint?: string | null
          host_net_payout?: number | null
          id?: string
          is_humanitarian_stay?: boolean
          is_non_refundable?: boolean
          listing_base_price?: number | null
          net_total?: number | null
          occupancy?: Json | null
          ota_commission?: number | null
          ota_name?: string | null
          ota_reservation?: Json | null
          ota_reservation_at?: string | null
          ota_reservation_facts?: Json | null
          ota_reservation_restricted?: Json | null
          ota_reviews?: Json | null
          payment_collect?: string | null
          payment_type?: string | null
          property_id?: string
          raw_payload?: Json | null
          raw_summary?: string | null
          reservation_url?: string | null
          source?: string
          status?: string
          synced_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "property_reservations_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      property_slug_history: {
        Row: {
          created_at: string
          id: string
          old_slug: string
          property_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          old_slug: string
          property_id: string
        }
        Update: {
          created_at?: string
          id?: string
          old_slug?: string
          property_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "property_slug_history_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      property_types: {
        Row: {
          account_owner_id: string
          created_at: string
          id: string
          label: string
          slug: string
        }
        ComputedFields: never
        Insert: {
          account_owner_id: string
          created_at?: string
          id?: string
          label: string
          slug: string
        }
        Update: {
          account_owner_id?: string
          created_at?: string
          id?: string
          label?: string
          slug?: string
        }
        Relationships: []
      }
      propriedades: {
        Row: {
          channex_listing_id: string | null
          channex_property_id: string | null
          channex_rate_plan_id: string | null
          channex_room_type_id: string | null
          created_at: string
          id: string
          nome: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          channex_listing_id?: string | null
          channex_property_id?: string | null
          channex_rate_plan_id?: string | null
          channex_room_type_id?: string | null
          created_at?: string
          id?: string
          nome: string
          status?: string
          updated_at?: string
        }
        Update: {
          channex_listing_id?: string | null
          channex_property_id?: string | null
          channex_rate_plan_id?: string | null
          channex_room_type_id?: string | null
          created_at?: string
          id?: string
          nome?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      provider_categories: {
        Row: {
          account_owner_id: string
          created_at: string
          id: string
          label: string
          slug: string
        }
        ComputedFields: never
        Insert: {
          account_owner_id: string
          created_at?: string
          id?: string
          label: string
          slug: string
        }
        Update: {
          account_owner_id?: string
          created_at?: string
          id?: string
          label?: string
          slug?: string
        }
        Relationships: []
      }
      public_rate_hits: {
        Row: {
          count: number
          key: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          count?: number
          key: string
          window_start?: string
        }
        Update: {
          count?: number
          key?: string
          window_start?: string
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          enabled: boolean
          endpoint: string
          id: string
          last_used_at: string | null
          p256dh: string
          quiet_hours_end: number | null
          quiet_hours_start: number | null
          sound_enabled: boolean
          updated_at: string
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth: string
          created_at?: string
          enabled?: boolean
          endpoint: string
          id?: string
          last_used_at?: string | null
          p256dh: string
          quiet_hours_end?: number | null
          quiet_hours_start?: number | null
          sound_enabled?: boolean
          updated_at?: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          enabled?: boolean
          endpoint?: string
          id?: string
          last_used_at?: string | null
          p256dh?: string
          quiet_hours_end?: number | null
          quiet_hours_start?: number | null
          sound_enabled?: boolean
          updated_at?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      reservas: {
        Row: {
          channex_booking_id: string | null
          channex_rate_plan_id: string | null
          channex_revision_id: string | null
          channex_room_type_id: string | null
          codigo_reserva_channex: string
          created_at: string
          data_checkin: string | null
          data_checkout: string | null
          email_hospede: string | null
          id: string
          moeda: string | null
          nome_hospede: string | null
          ota_name: string | null
          payload: Json | null
          propriedade_id: string | null
          status: string
          updated_at: string
          valor_total: number | null
        }
        ComputedFields: never
        Insert: {
          channex_booking_id?: string | null
          channex_rate_plan_id?: string | null
          channex_revision_id?: string | null
          channex_room_type_id?: string | null
          codigo_reserva_channex: string
          created_at?: string
          data_checkin?: string | null
          data_checkout?: string | null
          email_hospede?: string | null
          id?: string
          moeda?: string | null
          nome_hospede?: string | null
          ota_name?: string | null
          payload?: Json | null
          propriedade_id?: string | null
          status?: string
          updated_at?: string
          valor_total?: number | null
        }
        Update: {
          channex_booking_id?: string | null
          channex_rate_plan_id?: string | null
          channex_revision_id?: string | null
          channex_room_type_id?: string | null
          codigo_reserva_channex?: string
          created_at?: string
          data_checkin?: string | null
          data_checkout?: string | null
          email_hospede?: string | null
          id?: string
          moeda?: string | null
          nome_hospede?: string | null
          ota_name?: string | null
          payload?: Json | null
          propriedade_id?: string | null
          status?: string
          updated_at?: string
          valor_total?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "reservas_propriedade_id_fkey"
            columns: ["propriedade_id"]
            isOneToOne: false
            referencedRelation: "propriedades"
            referencedColumns: ["id"]
          },
        ]
      }
      reservation_records: {
        Row: {
          body: string | null
          card_mode: string | null
          category: string
          created_at: string
          created_by: string | null
          created_by_name: string | null
          duration_ms: number | null
          file_name: string | null
          group_id: string | null
          id: string
          is_resolution: boolean
          kind: string
          log_id: string | null
          mime: string | null
          property_id: string
          reservation_id: string | null
          situation_id: string | null
          size_bytes: number | null
          storage_path: string | null
          task_id: string | null
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          card_mode?: string | null
          category?: string
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          duration_ms?: number | null
          file_name?: string | null
          group_id?: string | null
          id?: string
          is_resolution?: boolean
          kind: string
          log_id?: string | null
          mime?: string | null
          property_id: string
          reservation_id?: string | null
          situation_id?: string | null
          size_bytes?: number | null
          storage_path?: string | null
          task_id?: string | null
        }
        Update: {
          body?: string | null
          card_mode?: string | null
          category?: string
          created_at?: string
          created_by?: string | null
          created_by_name?: string | null
          duration_ms?: number | null
          file_name?: string | null
          group_id?: string | null
          id?: string
          is_resolution?: boolean
          kind?: string
          log_id?: string | null
          mime?: string | null
          property_id?: string
          reservation_id?: string | null
          situation_id?: string | null
          size_bytes?: number | null
          storage_path?: string | null
          task_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reservation_records_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_records_situation_id_fkey"
            columns: ["situation_id"]
            isOneToOne: false
            referencedRelation: "service_situations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_records_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      reservation_records_trash: {
        Row: {
          deleted_at: string
          deleted_by: string | null
          id: string
          property_id: string
          purge_at: string
          records: NonNullable<Json>
          storage_paths: string[]
          tasks: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          deleted_at?: string
          deleted_by?: string | null
          id?: string
          property_id: string
          purge_at?: string
          records: NonNullable<Json>
          storage_paths?: string[]
          tasks?: NonNullable<Json>
        }
        Update: {
          deleted_at?: string
          deleted_by?: string | null
          id?: string
          property_id?: string
          purge_at?: string
          records?: NonNullable<Json>
          storage_paths?: string[]
          tasks?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "reservation_records_trash_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      service_providers: {
        Row: {
          account_owner_id: string
          address: string | null
          birth_date: string | null
          categories: string[]
          category: string
          cep: string | null
          city: string | null
          company: Json | null
          contract_end: string | null
          contract_start: string | null
          created_at: string
          created_by: string | null
          created_via: string
          district: string | null
          doc: string | null
          doc_type: string
          email: string | null
          hourly_rate_cents: number | null
          id: string
          is_company: boolean
          member_user_id: string | null
          name: string
          notes: string | null
          person_type: string
          phone: string | null
          phone_country: string | null
          state: string | null
          status: string
          status_changed_at: string | null
          trade_name: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_owner_id: string
          address?: string | null
          birth_date?: string | null
          categories?: string[]
          category?: string
          cep?: string | null
          city?: string | null
          company?: Json | null
          contract_end?: string | null
          contract_start?: string | null
          created_at?: string
          created_by?: string | null
          created_via?: string
          district?: string | null
          doc?: string | null
          doc_type?: string
          email?: string | null
          hourly_rate_cents?: number | null
          id?: string
          is_company?: boolean
          member_user_id?: string | null
          name: string
          notes?: string | null
          person_type?: string
          phone?: string | null
          phone_country?: string | null
          state?: string | null
          status?: string
          status_changed_at?: string | null
          trade_name?: string | null
          updated_at?: string
        }
        Update: {
          account_owner_id?: string
          address?: string | null
          birth_date?: string | null
          categories?: string[]
          category?: string
          cep?: string | null
          city?: string | null
          company?: Json | null
          contract_end?: string | null
          contract_start?: string | null
          created_at?: string
          created_by?: string | null
          created_via?: string
          district?: string | null
          doc?: string | null
          doc_type?: string
          email?: string | null
          hourly_rate_cents?: number | null
          id?: string
          is_company?: boolean
          member_user_id?: string | null
          name?: string
          notes?: string | null
          person_type?: string
          phone?: string | null
          phone_country?: string | null
          state?: string | null
          status?: string
          status_changed_at?: string | null
          trade_name?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      service_situations: {
        Row: {
          account_owner_id: string
          created_at: string
          created_by: string | null
          deleted_at: string | null
          detail: string | null
          id: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_owner_id: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          detail?: string | null
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          account_owner_id?: string
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          detail?: string | null
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      sigma_city_faqs: {
        Row: {
          answer: string
          city_key: string
          created_at: string
          id: string
          position: number
          question: string
          tags: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          answer: string
          city_key: string
          created_at?: string
          id?: string
          position?: number
          question: string
          tags?: string[]
          updated_at?: string
        }
        Update: {
          answer?: string
          city_key?: string
          created_at?: string
          id?: string
          position?: number
          question?: string
          tags?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sigma_city_faqs_city_key_fkey"
            columns: ["city_key"]
            isOneToOne: false
            referencedRelation: "sigma_city_packs"
            referencedColumns: ["city_key"]
          },
        ]
      }
      sigma_city_marketplace: {
        Row: {
          city_key: string
          created_at: string
          description: string | null
          id: string
          label: string
          position: number
          updated_at: string
          url: string
        }
        ComputedFields: never
        Insert: {
          city_key: string
          created_at?: string
          description?: string | null
          id?: string
          label: string
          position?: number
          updated_at?: string
          url: string
        }
        Update: {
          city_key?: string
          created_at?: string
          description?: string | null
          id?: string
          label?: string
          position?: number
          updated_at?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "sigma_city_marketplace_city_key_fkey"
            columns: ["city_key"]
            isOneToOne: false
            referencedRelation: "sigma_city_packs"
            referencedColumns: ["city_key"]
          },
        ]
      }
      sigma_city_packs: {
        Row: {
          city_key: string
          city_label: string
          country: string | null
          cover_url: string | null
          created_at: string
          id: string
          is_published: boolean
          notes: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          city_key: string
          city_label: string
          country?: string | null
          cover_url?: string | null
          created_at?: string
          id?: string
          is_published?: boolean
          notes?: string | null
          updated_at?: string
        }
        Update: {
          city_key?: string
          city_label?: string
          country?: string | null
          cover_url?: string | null
          created_at?: string
          id?: string
          is_published?: boolean
          notes?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      sigma_city_recommendations: {
        Row: {
          address: string | null
          category: string | null
          city_key: string
          created_at: string
          id: string
          image_url: string | null
          lat: number | null
          lng: number | null
          maps_url: string | null
          name: string
          note: string | null
          opening_hours: string[] | null
          place_id: string | null
          position: number
          rating: number | null
          type: string
          updated_at: string
          user_ratings_total: number | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          category?: string | null
          city_key: string
          created_at?: string
          id?: string
          image_url?: string | null
          lat?: number | null
          lng?: number | null
          maps_url?: string | null
          name: string
          note?: string | null
          opening_hours?: string[] | null
          place_id?: string | null
          position?: number
          rating?: number | null
          type: string
          updated_at?: string
          user_ratings_total?: number | null
        }
        Update: {
          address?: string | null
          category?: string | null
          city_key?: string
          created_at?: string
          id?: string
          image_url?: string | null
          lat?: number | null
          lng?: number | null
          maps_url?: string | null
          name?: string
          note?: string | null
          opening_hours?: string[] | null
          place_id?: string | null
          position?: number
          rating?: number | null
          type?: string
          updated_at?: string
          user_ratings_total?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "sigma_city_recommendations_city_key_fkey"
            columns: ["city_key"]
            isOneToOne: false
            referencedRelation: "sigma_city_packs"
            referencedColumns: ["city_key"]
          },
        ]
      }
      stakeholder_activities: {
        Row: {
          account_owner_id: string
          created_at: string
          created_by: string | null
          description: string | null
          due_date: string | null
          id: string
          priority: string
          property_id: string | null
          stakeholder_id: string
          stakeholder_type: string
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_owner_id: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          priority?: string
          property_id?: string | null
          stakeholder_id: string
          stakeholder_type: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          account_owner_id?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          due_date?: string | null
          id?: string
          priority?: string
          property_id?: string | null
          stakeholder_id?: string
          stakeholder_type?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "stakeholder_activities_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      stakeholder_events: {
        Row: {
          account_owner_id: string
          created_at: string
          created_by: string | null
          id: string
          kind: string
          message: string
          metadata: NonNullable<Json>
          stakeholder_id: string
          stakeholder_type: string
        }
        ComputedFields: never
        Insert: {
          account_owner_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          message: string
          metadata?: NonNullable<Json>
          stakeholder_id: string
          stakeholder_type: string
        }
        Update: {
          account_owner_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          message?: string
          metadata?: NonNullable<Json>
          stakeholder_id?: string
          stakeholder_type?: string
        }
        Relationships: []
      }
      stakeholder_link_aliases: {
        Row: {
          account_owner_id: string
          alias_kind: string
          alias_value: string
          created_at: string
          created_by: string | null
          id: string
          stakeholder_id: string
          stakeholder_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_owner_id: string
          alias_kind: string
          alias_value: string
          created_at?: string
          created_by?: string | null
          id?: string
          stakeholder_id: string
          stakeholder_type: string
          updated_at?: string
        }
        Update: {
          account_owner_id?: string
          alias_kind?: string
          alias_value?: string
          created_at?: string
          created_by?: string | null
          id?: string
          stakeholder_id?: string
          stakeholder_type?: string
          updated_at?: string
        }
        Relationships: []
      }
      subscriptions: {
        Row: {
          admin_notes: string | null
          billing_paused: boolean
          cancel_at_period_end: boolean | null
          created_at: string | null
          current_period_end: string | null
          current_period_start: string | null
          environment: string
          id: string
          is_manual: boolean
          listing_quantity: number | null
          max_guides_override: number | null
          price_id: string
          product_id: string
          status: string
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          trial_ends_at: string | null
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          admin_notes?: string | null
          billing_paused?: boolean
          cancel_at_period_end?: boolean | null
          created_at?: string | null
          current_period_end?: string | null
          current_period_start?: string | null
          environment?: string
          id?: string
          is_manual?: boolean
          listing_quantity?: number | null
          max_guides_override?: number | null
          price_id: string
          product_id: string
          status?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          trial_ends_at?: string | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          admin_notes?: string | null
          billing_paused?: boolean
          cancel_at_period_end?: boolean | null
          created_at?: string | null
          current_period_end?: string | null
          current_period_start?: string | null
          environment?: string
          id?: string
          is_manual?: boolean
          listing_quantity?: number | null
          max_guides_override?: number | null
          price_id?: string
          product_id?: string
          status?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          trial_ends_at?: string | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      suppressed_emails: {
        Row: {
          created_at: string
          email: string
          id: string
          metadata: Json | null
          reason: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          metadata?: Json | null
          reason: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          metadata?: Json | null
          reason?: string
        }
        Relationships: []
      }
      task_completions: {
        Row: {
          amount_due_cents: number | null
          amount_paid_cents: number | null
          amount_spent_cents: number | null
          completed_at: string
          completed_by: string | null
          cost_payer: string | null
          cost_payer_id: string | null
          difference_cents: number | null
          difference_to: string | null
          difference_to_id: string | null
          id: string
          log_id: string | null
          paid_by: string | null
          paid_by_id: string | null
          reservation_id: string | null
          resolution_note: string | null
          resolution_received: boolean
          resolved_by_provider_id: string | null
          task_id: string
        }
        ComputedFields: never
        Insert: {
          amount_due_cents?: number | null
          amount_paid_cents?: number | null
          amount_spent_cents?: number | null
          completed_at?: string
          completed_by?: string | null
          cost_payer?: string | null
          cost_payer_id?: string | null
          difference_cents?: number | null
          difference_to?: string | null
          difference_to_id?: string | null
          id?: string
          log_id?: string | null
          paid_by?: string | null
          paid_by_id?: string | null
          reservation_id?: string | null
          resolution_note?: string | null
          resolution_received?: boolean
          resolved_by_provider_id?: string | null
          task_id: string
        }
        Update: {
          amount_due_cents?: number | null
          amount_paid_cents?: number | null
          amount_spent_cents?: number | null
          completed_at?: string
          completed_by?: string | null
          cost_payer?: string | null
          cost_payer_id?: string | null
          difference_cents?: number | null
          difference_to?: string | null
          difference_to_id?: string | null
          id?: string
          log_id?: string | null
          paid_by?: string | null
          paid_by_id?: string | null
          reservation_id?: string | null
          resolution_note?: string | null
          resolution_received?: boolean
          resolved_by_provider_id?: string | null
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_completions_resolved_by_provider_id_fkey"
            columns: ["resolved_by_provider_id"]
            isOneToOne: false
            referencedRelation: "service_providers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_completions_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      task_recurrences: {
        Row: {
          account_owner_id: string
          anchor_day: number
          category: string
          created_at: string
          created_by: string | null
          description: string | null
          ends_on: string | null
          id: string
          in_cleaning_checklist: boolean
          interval_n: number
          next_date: string | null
          property_id: string
          series_key: string | null
          start_date: string
          status: string
          title: string
          unit: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_owner_id: string
          anchor_day: number
          category: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          ends_on?: string | null
          id?: string
          in_cleaning_checklist?: boolean
          interval_n?: number
          next_date?: string | null
          property_id: string
          series_key?: string | null
          start_date: string
          status?: string
          title: string
          unit: string
          updated_at?: string
        }
        Update: {
          account_owner_id?: string
          anchor_day?: number
          category?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          ends_on?: string | null
          id?: string
          in_cleaning_checklist?: boolean
          interval_n?: number
          next_date?: string | null
          property_id?: string
          series_key?: string | null
          start_date?: string
          status?: string
          title?: string
          unit?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_recurrences_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
        ]
      }
      tasks: {
        Row: {
          account_owner_id: string
          amount_due_cents: number | null
          amount_paid_cents: number | null
          amount_spent_cents: number | null
          auto_link_checkout: boolean
          category: string
          completed_at: string | null
          cost_payer: string | null
          cost_payer_id: string | null
          created_at: string
          created_by: string | null
          description: string | null
          difference_cents: number | null
          difference_to: string | null
          difference_to_id: string | null
          due_date: string | null
          id: string
          log_id: string | null
          owner_contact_id: string | null
          paid_by: string | null
          paid_by_id: string | null
          priority: string
          property_id: string | null
          provider_report_amount_cents: number | null
          provider_report_at: string | null
          provider_report_by: string | null
          provider_report_by_name: string | null
          provider_report_note: string | null
          provider_report_status: string | null
          recurrence_days: number | null
          recurrence_id: string | null
          reservation_id: string | null
          resolution_note: string | null
          resolution_received: boolean
          resolved_by_provider_id: string | null
          show_in_cleaning: boolean
          situation: string | null
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_owner_id: string
          amount_due_cents?: number | null
          amount_paid_cents?: number | null
          amount_spent_cents?: number | null
          auto_link_checkout?: boolean
          category?: string
          completed_at?: string | null
          cost_payer?: string | null
          cost_payer_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          difference_cents?: number | null
          difference_to?: string | null
          difference_to_id?: string | null
          due_date?: string | null
          id?: string
          log_id?: string | null
          owner_contact_id?: string | null
          paid_by?: string | null
          paid_by_id?: string | null
          priority?: string
          property_id?: string | null
          provider_report_amount_cents?: number | null
          provider_report_at?: string | null
          provider_report_by?: string | null
          provider_report_by_name?: string | null
          provider_report_note?: string | null
          provider_report_status?: string | null
          recurrence_days?: number | null
          recurrence_id?: string | null
          reservation_id?: string | null
          resolution_note?: string | null
          resolution_received?: boolean
          resolved_by_provider_id?: string | null
          show_in_cleaning?: boolean
          situation?: string | null
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          account_owner_id?: string
          amount_due_cents?: number | null
          amount_paid_cents?: number | null
          amount_spent_cents?: number | null
          auto_link_checkout?: boolean
          category?: string
          completed_at?: string | null
          cost_payer?: string | null
          cost_payer_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          difference_cents?: number | null
          difference_to?: string | null
          difference_to_id?: string | null
          due_date?: string | null
          id?: string
          log_id?: string | null
          owner_contact_id?: string | null
          paid_by?: string | null
          paid_by_id?: string | null
          priority?: string
          property_id?: string | null
          provider_report_amount_cents?: number | null
          provider_report_at?: string | null
          provider_report_by?: string | null
          provider_report_by_name?: string | null
          provider_report_note?: string | null
          provider_report_status?: string | null
          recurrence_days?: number | null
          recurrence_id?: string | null
          reservation_id?: string | null
          resolution_note?: string | null
          resolution_received?: boolean
          resolved_by_provider_id?: string | null
          show_in_cleaning?: boolean
          situation?: string | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_owner_contact_id_fkey"
            columns: ["owner_contact_id"]
            isOneToOne: false
            referencedRelation: "property_owners"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_property_id_fkey"
            columns: ["property_id"]
            isOneToOne: false
            referencedRelation: "properties"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_recurrence_id_fkey"
            columns: ["recurrence_id"]
            isOneToOne: false
            referencedRelation: "task_recurrences"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_resolved_by_provider_id_fkey"
            columns: ["resolved_by_provider_id"]
            isOneToOne: false
            referencedRelation: "service_providers"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      whatsapp_templates: {
        Row: {
          body: string
          category: string
          created_at: string
          id: string
          language: string
          name: string
          owner_id: string
          sinch_template_id: string | null
          status: string
          updated_at: string
          variables: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          body: string
          category?: string
          created_at?: string
          id?: string
          language?: string
          name: string
          owner_id: string
          sinch_template_id?: string | null
          status?: string
          updated_at?: string
          variables?: NonNullable<Json>
        }
        Update: {
          body?: string
          category?: string
          created_at?: string
          id?: string
          language?: string
          name?: string
          owner_id?: string
          sinch_template_id?: string | null
          status?: string
          updated_at?: string
          variables?: NonNullable<Json>
        }
        Relationships: []
      }
    }
    Views: {
      ai_cost_attempts: {
        Row: {
          adjustments: number | null
          ai_call_id: string | null
          attempt_id: string | null
          attempt_no: number | null
          budget_at: string | null
          budget_domain: string | null
          cached_input_tokens: number | null
          calculated_cost_usd: number | null
          catalog_version: string | null
          conversation_id: string | null
          cost_basis: string | null
          cost_status: string | null
          error_code: string | null
          http_status: number | null
          input_tokens: number | null
          latency_ms: number | null
          message_id: string | null
          missing_ids: string[] | null
          model_id: string | null
          occurred_at: string | null
          origin: string | null
          other_units: Json | null
          outcome: string | null
          output_tokens: number | null
          price_cache_read: number | null
          price_input: number | null
          price_keys: Json | null
          price_modality: string | null
          price_output: number | null
          property_id: string | null
          provider_cost_source: string | null
          provider_cost_usd: number | null
          provider_request_id: string | null
          reasoning_tokens: number | null
          reservation_id: string | null
          reserved_cost_usd: number | null
          route: string | null
          scope: string | null
          settled_at: string | null
          tenant_id: string | null
          trace_id: string | null
          turn_id: string | null
          unattributed_reason: string | null
          upstream_provider: string | null
          usage_source: string | null
          wire: string | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      _may_inspect_user: { Args: { _user_id: string }; Returns: boolean }
      accept_my_account_invite: {
        Args: { _invite_id: string }
        Returns: boolean
      }
      account_member_role_of: {
        Args: { _owner_id: string; _user_id: string }
        Returns: Database["public"]["Enums"]["account_member_role"]
      }
      ai_cost_adjust: { Args: { p: Json }; Returns: Json }
      ai_cost_open_attempt: { Args: { p: Json }; Returns: Json }
      ai_cost_origin_domain: { Args: { p_origin: string }; Returns: string }
      ai_cost_rollup: {
        Args: {
          p_from: string
          p_level: string
          p_tenant_id?: string
          p_to: string
        }
        Returns: {
          attempts: number
          calculated_cost_usd: number
          calls: number
          input_tokens: number
          level_key: string
          output_tokens: number
          provider_cost_usd: number
          unconfirmed_attempts: number
          unconfirmed_reserved_usd: number
          unpriced_attempts: number
        }[]
      }
      ai_cost_settle_attempt: { Args: { p: Json }; Returns: Json }
      ai_price_rates_at: {
        Args: {
          p_at: string
          p_modality: string
          p_model_id: string
          p_route: string
        }
        Returns: {
          price: number
          rate_category: string
          valid_from: string
          valid_to: string
          version_key: string
        }[]
      }
      assistant_budget_state: {
        Args: { p_tenant: string }
        Returns: {
          elastic_cap_usd: number
          limit_usd: number
          spent_usd: number
        }[]
      }
      bump_memory_usage: {
        Args: { _ids: string[]; _outcome?: string }
        Returns: undefined
      }
      can_access_stakeholder_data: {
        Args: { _owner_id: string; _user_id: string }
        Returns: boolean
      }
      can_join_presence_topic: { Args: { _topic: string }; Returns: boolean }
      can_manage_stay_authorizations: {
        Args: { _property_id: string; _user_id: string }
        Returns: boolean
      }
      can_read_permission_catalog: {
        Args: { _user_id: string }
        Returns: boolean
      }
      can_read_system_doc: { Args: { _audience: string[] }; Returns: boolean }
      claim_billing_sync: {
        Args: { _limit?: number }
        Returns: {
          owner_id: string
          requested_at: string
        }[]
      }
      current_verified_email: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      decline_my_account_invite: {
        Args: { _invite_id: string }
        Returns: boolean
      }
      dispatch_guest_ai_turn: { Args: { p_turn: Json }; Returns: number }
      enqueue_billing_sync: { Args: { _owner_id: string }; Returns: undefined }
      finish_billing_sync: {
        Args: { _error: string; _owner_id: string; _requested_at: string }
        Returns: undefined
      }
      fiscal_attempt_mark_sent: {
        Args: {
          p_attempt: string
          p_authorization: string
          p_dispatch_owner: string
          p_epsilon?: string
          p_permitted_session_users: string[]
          p_trigger_origin?: string
          p_trigger_request_id?: string
        }
        Returns: Json
      }
      fiscal_attempt_mark_unknown: {
        Args: { p_attempt: string; p_reason: string }
        Returns: undefined
      }
      fiscal_attempt_plan: {
        Args: { p_adapter_version: string; p_operation: string }
        Returns: string
      }
      fiscal_attempt_record_payload: {
        Args: { p_attempt: string; p_body_hash: string; p_body_redacted: Json }
        Returns: string
      }
      fiscal_attempt_record_response: {
        Args: {
          p_attempt: string
          p_body_hash: string
          p_body_redacted: Json
          p_http_status: number
          p_response_class: string
        }
        Returns: undefined
      }
      fiscal_attempt_sweep_unknown: {
        Args: { p_threshold?: string }
        Returns: number
      }
      fiscal_attempt_transition_allowed: {
        Args: { p_from: string; p_to: string }
        Returns: boolean
      }
      fiscal_authorization_issue: {
        Args: {
          p_authorized_by: string
          p_config_version: number
          p_key_fingerprint: string
          p_operation: string
          p_payload_hash: string
          p_signature: string
          p_ttl: string
        }
        Returns: string
      }
      fiscal_document_apply_query: {
        Args: {
          p_access_key: string
          p_body_hash: string
          p_body_redacted: Json
          p_operation: string
          p_protocol: string
          p_provider_status: string
          p_result: string
        }
        Returns: Json
      }
      fiscal_document_transition_allowed: {
        Args: { p_from: string; p_to: string }
        Returns: boolean
      }
      fiscal_operation_confirm_absence: {
        Args: {
          p_min_queries?: number
          p_min_span?: string
          p_operation: string
        }
        Returns: Json
      }
      fiscal_operation_create: {
        Args: {
          p_company: string
          p_created_by: string
          p_document: string
          p_kind: string
          p_owner: string
          p_payload: Json
        }
        Returns: string
      }
      fiscal_operation_transition_allowed: {
        Args: { p_from: string; p_to: string }
        Returns: boolean
      }
      fiscal_reconcile_candidates: {
        Args: { p_limit?: number; p_stale?: string }
        Returns: {
          company_id: string
          document_id: string
          document_kind: string
          op_kind: string
          operation_id: string
          owner_id: string
          ref: string
        }[]
      }
      fiscal_webhook_claim: {
        Args: { p_limit?: number }
        Returns: {
          attempts: number
          body_hash: string
          body_redacted: NonNullable<Json>
          claimed_until: string | null
          connection_id: string
          dedupe_key: string
          id: string
          last_error: string | null
          owner_id: string | null
          processed_at: string | null
          received_at: string
          ref: string | null
          status: string
        }[]
        SetofOptions: {
          from: "*"
          to: "fiscal_webhook_events"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      fiscal_webhook_finish: {
        Args: { p_error?: string; p_event: string; p_status: string }
        Returns: undefined
      }
      fiscal_webhook_ingest: {
        Args: {
          p_body: Json
          p_body_hash: string
          p_connection: string
          p_dedupe_key: string
          p_ref: string
        }
        Returns: Json
      }
      guest_ai_budget_state: {
        Args: {
          p_daily_cost_limit_usd: number
          p_property_id: string
          p_reserve: number
          p_tenant_id: string
        }
        Returns: {
          account_cap: number
          account_spent: number
          listing_spent: number
          unit: number
        }[]
      }
      guest_ai_claim_stay_memory: {
        Args: { p_lease_seconds: number; p_reservation_id: string }
        Returns: Json
      }
      guest_ai_claim_turn: {
        Args: {
          p_conversation_id: string
          p_daily_cost_limit_usd: number
          p_property_id: string
          p_surface: string
          p_tenant_id: string
          p_trigger_message_id: string
          p_turn_cost_ceiling_usd: number
        }
        Returns: Json
      }
      guest_ai_decision_claim: {
        Args: { p_actor: string; p_decision_id: string; p_option_id: string }
        Returns: Json
      }
      guest_ai_decision_consolidate: {
        Args: {
          p_choice: string
          p_decision_id: string
          p_scope: string
          p_user: string
        }
        Returns: boolean
      }
      guest_ai_decision_consolidation_release: {
        Args: { p_decision_id: string; p_user: string }
        Returns: undefined
      }
      guest_ai_decision_expire: {
        Args: { p_decision_id: string }
        Returns: Json
      }
      guest_ai_decision_mark_reply: {
        Args: { p_decision_id: string; p_message_id: string; p_status: string }
        Returns: Json
      }
      guest_ai_decision_open: {
        Args: {
          p_conversation_id: string
          p_kind: string
          p_options: Json
          p_property_id: string
          p_question_text: string
          p_tenant_id: string
          p_trigger_message_id: string
        }
        Returns: Json
      }
      guest_ai_finish_stay_memory: {
        Args: {
          p_call_sent: boolean
          p_reason: string
          p_reservation_id: string
          p_status: string
          p_token: string
        }
        Returns: Json
      }
      guest_ai_guest_name_compatible: {
        Args: { a: string; b: string }
        Returns: boolean
      }
      guest_ai_learning_propose: {
        Args: {
          p_category: string
          p_evidence_refs: string[]
          p_property_id: string
          p_source: string
          p_statement: string
        }
        Returns: string
      }
      guest_ai_learning_review: {
        Args: { p_action: string; p_id: string; p_note?: string }
        Returns: string
      }
      guest_ai_link_guest_identity: {
        Args: {
          p_canonical_id: string
          p_guest_name: string
          p_kind: string
          p_tenant_id: string
          p_value: string
        }
        Returns: Json
      }
      guest_ai_normalize_phone: { Args: { p_phone: string }; Returns: string }
      guest_ai_ops_claim: {
        Args: {
          p_action: string
          p_card_before: Json
          p_conversation_id: string
          p_evidence_message_id: string
          p_madrugada: boolean
          p_property_id: string
          p_proposed_date: string
          p_proposed_time: string
          p_reservation_id: string
          p_suggestion_id: string
          p_tenant_id: string
          p_trigger_message_id: string
        }
        Returns: Json
      }
      guest_ai_ops_finish: {
        Args: {
          p_card_after: Json
          p_code: string
          p_id: string
          p_outcome: string
        }
        Returns: Json
      }
      guest_ai_ops_record: {
        Args: {
          p_action: string
          p_card_before: Json
          p_code: string
          p_conversation_id: string
          p_evidence_message_id: string
          p_madrugada: boolean
          p_mode: string
          p_outcome: string
          p_property_id: string
          p_proposed_date: string
          p_proposed_time: string
          p_reservation_id: string
          p_suggestion_id: string
          p_tenant_id: string
          p_trigger_message_id: string
        }
        Returns: Json
      }
      guest_ai_pending_stay_memories: {
        Args: { p_limit: number }
        Returns: {
          checkout_confirmed_at: string
          checkout_date: string
          property_id: string
          reservation_id: string
          tenant_id: string
        }[]
      }
      guest_ai_property_ai_on: {
        Args: { p_property_id: string }
        Returns: unknown
      }
      guest_ai_purge_turns: { Args: Record<PropertyKey, never>; Returns: Json }
      guest_ai_record_stay_summary: {
        Args: {
          p_behavioral_notes: Json
          p_call_sent: boolean
          p_internal_assessment: Json
          p_reservation_id: string
          p_summary: Json
          p_token: string
        }
        Returns: Json
      }
      guest_ai_record_trace: { Args: { p_trace: Json }; Returns: undefined }
      guest_ai_regional_record_use: {
        Args: { p_conversation_id: string; p_ids: string[] }
        Returns: undefined
      }
      guest_ai_release_unsent_turn: {
        Args: {
          p_before: string
          p_conversation_id: string
          p_trigger_message_id: string
        }
        Returns: number
      }
      guest_ai_resolve_guest_profile: {
        Args: {
          p_ota_account_id: string
          p_phones: string[]
          p_tenant_id: string
        }
        Returns: Json
      }
      guest_ai_stay_memory_backlog: {
        Args: Record<PropertyKey, never>
        Returns: {
          alert: string
          attempts: number
          cycles: number
          deferrals: number
          first_cycle_at: string
          next_attempt_at: string
          reason: string
          reservation_id: string
          status: string
          tenant_id: string
        }[]
      }
      guest_ai_stay_memory_bind_titular: {
        Args: { p_reservation_id: string; p_token: string }
        Returns: Json
      }
      guest_ai_stay_memory_profile: {
        Args: { p_reservation_id: string; p_token: string }
        Returns: Json
      }
      guest_ai_stay_memory_scope: {
        Args: { p_reservation_id: string }
        Returns: {
          ai_on: unknown
          confirmed_at: string
          in_scope: boolean
          property_id: string
          reason: string
          tenant_id: string
        }[]
      }
      guest_ai_stay_memory_titular: {
        Args: { p_reservation_id: string }
        Returns: {
          guest_name: string
          ota: string
          phones: string[]
          property_id: string
          tenant_id: string
        }[]
      }
      guest_ai_stay_memory_titular_matches: {
        Args: {
          p_canonical_id: string
          p_reservation_id: string
          p_tenant_id: string
        }
        Returns: boolean
      }
      guest_ai_store_turn: {
        Args: {
          p_attempt: number
          p_context_credential_policy: string
          p_context_dossier_entries: number
          p_context_history_messages: number
          p_context_human_in_command: boolean
          p_context_reservation_linked: boolean
          p_context_sender_identity: string
          p_context_stay_phase: string
          p_cost_usd: number
          p_gateway_error: string
          p_handoff_needed: boolean
          p_handoff_urgency: string
          p_input_tokens: number
          p_intents: string[]
          p_internal_question: string
          p_latency_ms: number
          p_model_id: string
          p_outcome_code: string
          p_outcome_kind: string
          p_output_tokens: number
          p_state: string
          p_strategy: string
          p_suggestion_id: string
          p_text: string
          p_warnings: string[]
        }
        Returns: Json
      }
      guest_ai_try_jsonb: { Args: { p: string }; Returns: Json }
      guest_ai_turn_state: { Args: { p_suggestion_id: string }; Returns: Json }
      guest_ai_turn_summary: {
        Args: {
          r: Omit<
            Database["public"]["Tables"]["guest_ai_turns"]["Row"],
            Database["public"]["Tables"]["guest_ai_turns"]["ComputedFields"]
          >
        }
        Returns: Json
      }
      guest_ai_upsert_titular_profile: {
        Args: {
          p_guest_name: string
          p_ota_account_id: string
          p_phones: string[]
          p_tenant_id: string
        }
        Returns: Json
      }
      has_active_subscription: {
        Args: { check_env?: string; user_uuid: string }
        Returns: boolean
      }
      has_member_permission: {
        Args: {
          _owner_id: string
          _permission: Database["public"]["Enums"]["member_permission"]
          _user_id: string
        }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      internal_set_checkin_credentials_release: {
        Args: { _actor: string; _arrival_status_id: string; _release: boolean }
        Returns: undefined
      }
      internal_set_late_checkout: {
        Args: { _actor: string; _arrival_status_id: string; _time: string }
        Returns: undefined
      }
      is_account_member: {
        Args: { _owner_id: string; _user_id: string }
        Returns: boolean
      }
      kick_billing_snapshot: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      kick_billing_sync: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      kick_card_check: { Args: Record<PropertyKey, never>; Returns: undefined }
      match_ai_kb_chunks: {
        Args: {
          _owner_id: string
          _property_id?: string
          match_count?: number
          query_embedding: string
        }
        Returns: {
          confidence: number
          content: string
          id: string
          similarity: number
          source: string
          source_id: string
          title: string
        }[]
      }
      match_ai_memories: {
        Args: {
          _owner_id: string
          _property_id?: string
          _subject_key?: string
          match_count?: number
          query_embedding: string
        }
        Returns: {
          category: string
          confidence: number
          content: string
          id: string
          importance: number
          kind: string
          last_seen_at: string
          property_id: string
          scope: string
          similarity: number
          source: string
          subject_key: string
          title: string
        }[]
      }
      match_ai_precedents: {
        Args: {
          _owner_id: string
          _property_id: string
          match_count: number
          query_embedding: string
        }
        Returns: {
          conduct: string
          confidence: number
          example_reply: string
          failure_count: number
          id: string
          phases: string[]
          property_id: string
          scope: string
          similarity: number
          situation: string
          source: string
          success_count: number
          topic: string
          updated_at: string
          why: string
        }[]
      }
      match_ai_system_docs: {
        Args: { match_count?: number; query_embedding: string }
        Returns: {
          audience: string[]
          content: string
          doc_key: string
          id: string
          kind: string
          similarity: number
          source_path: string
          title: string
        }[]
      }
      member_can_see_property: {
        Args: { _owner_id: string; _property_id: string; _user_id: string }
        Returns: boolean
      }
      member_sees_all_properties: {
        Args: { _owner_id: string; _user_id: string }
        Returns: boolean
      }
      merge_duplicate_stay: {
        Args: { _dup: string; _keep: string }
        Returns: undefined
      }
      place_photo_known: { Args: { _name: string }; Returns: boolean }
      property_is_published: {
        Args: { _property_id: string }
        Returns: boolean
      }
      public_rate_hit: {
        Args: { p_key: string; p_max: number; p_window_seconds: number }
        Returns: boolean
      }
      replace_permission_assignment: {
        Args: {
          _access_level: Database["public"]["Enums"]["permission_access_level"]
          _created_by?: string
          _permission_node_id: string
          _scope_id?: string
          _scope_type: Database["public"]["Enums"]["permission_scope_type"]
          _tenant_id: string
          _user_id: string
        }
        Returns: {
          access_level: Database["public"]["Enums"]["permission_access_level"]
          created_at: string
          created_by: string | null
          id: string
          permission_node_id: string
          scope_id: string | null
          scope_type: Database["public"]["Enums"]["permission_scope_type"]
          tenant_id: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "permission_assignments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      search_ai_kb_chunks_text: {
        Args: {
          _owner_id: string
          _property_id?: string
          _query: string
          match_count?: number
        }
        Returns: {
          confidence: number
          content: string
          id: string
          rank: number
          source: string
          source_id: string
          title: string
        }[]
      }
      search_ai_memories_text: {
        Args: {
          _owner_id: string
          _property_id?: string
          _query: string
          _subject_key?: string
          match_count?: number
        }
        Returns: {
          category: string
          confidence: number
          content: string
          id: string
          importance: number
          kind: string
          last_seen_at: string
          property_id: string
          rank: number
          scope: string
          source: string
          subject_key: string
          title: string
        }[]
      }
      search_ai_system_docs_text: {
        Args: { _query: string; match_count?: number }
        Returns: {
          audience: string[]
          content: string
          doc_key: string
          id: string
          kind: string
          rank: number
          source_path: string
          title: string
        }[]
      }
      sync_stakeholder_member_scope: {
        Args: { _owner_id: string; _user_id: string }
        Returns: undefined
      }
      user_can_access_property: {
        Args: { _property_id: string; _user_id: string }
        Returns: boolean
      }
      user_is_group_member: {
        Args: { _group_id: string; _user_id: string }
        Returns: boolean
      }
      user_owns_property_in_city: {
        Args: { _city_key: string; _user_id: string }
        Returns: boolean
      }
    }
    Enums: {
      access_mode: "public" | "pin"
      account_member_role: "owner" | "agent" | "viewer"
      account_member_status: "pending" | "active" | "revoked"
      app_role: "admin" | "host"
      chat_conversation_status: "ai" | "needs_human" | "assigned" | "resolved"
      chat_sender_type: "guest" | "ai" | "human" | "system"
      guide_language: "pt" | "en"
      member_permission:
        | "chat_respond"
        | "ai_train"
        | "library_edit"
        | "clients_manage"
        | "trial_manage"
        | "pricing_override"
        | "library_view"
        | "ai_view"
        | "chat_view"
        | "operation_view"
        | "operation_edit"
        | "guests_view"
        | "guests_edit"
      permission_access_level: "NONE" | "READ" | "WRITE"
      permission_migration_mode:
        | "legacy"
        | "monitoring"
        | "enforced"
        | "completed"
      permission_node_type:
        | "PAGE"
        | "SUBPAGE"
        | "TAB"
        | "RESOURCE"
        | "FIELD"
        | "SECTION"
      permission_scope_type:
        | "GLOBAL"
        | "TENANT"
        | "CLIENT"
        | "PROPERTY"
        | "RECORD"
      permission_system_role:
        | "OWNER"
        | "SYSTEM"
        | "ADMIN_SAAS"
        | "CRON"
        | "INTEGRATION"
      rec_scope: "nearby" | "city"
      rec_type:
        | "restaurant"
        | "bar"
        | "cafe"
        | "beach"
        | "attraction"
        | "market"
        | "pharmacy"
        | "park"
        | "nightlife"
        | "shopping"
        | "other"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      access_mode: ["public", "pin"],
      account_member_role: ["owner", "agent", "viewer"],
      account_member_status: ["pending", "active", "revoked"],
      app_role: ["admin", "host"],
      chat_conversation_status: ["ai", "needs_human", "assigned", "resolved"],
      chat_sender_type: ["guest", "ai", "human", "system"],
      guide_language: ["pt", "en"],
      member_permission: [
        "chat_respond",
        "ai_train",
        "library_edit",
        "clients_manage",
        "trial_manage",
        "pricing_override",
        "library_view",
        "ai_view",
        "chat_view",
        "operation_view",
        "operation_edit",
        "guests_view",
        "guests_edit",
      ],
      permission_access_level: ["NONE", "READ", "WRITE"],
      permission_migration_mode: [
        "legacy",
        "monitoring",
        "enforced",
        "completed",
      ],
      permission_node_type: [
        "PAGE",
        "SUBPAGE",
        "TAB",
        "RESOURCE",
        "FIELD",
        "SECTION",
      ],
      permission_scope_type: [
        "GLOBAL",
        "TENANT",
        "CLIENT",
        "PROPERTY",
        "RECORD",
      ],
      permission_system_role: [
        "OWNER",
        "SYSTEM",
        "ADMIN_SAAS",
        "CRON",
        "INTEGRATION",
      ],
      rec_scope: ["nearby", "city"],
      rec_type: [
        "restaurant",
        "bar",
        "cafe",
        "beach",
        "attraction",
        "market",
        "pharmacy",
        "park",
        "nightlife",
        "shopping",
        "other",
      ],
    },
  },
} as const
