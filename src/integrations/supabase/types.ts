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
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      agent_scores: {
        Row: {
          level: number
          streak: number
          total_points: number
          updated_at: string
          user_id: string
        }
        Insert: {
          level?: number
          streak?: number
          total_points?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          level?: number
          streak?: number
          total_points?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_scores_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_knowledge_docs: {
        Row: {
          created_at: string
          extracted_text: string | null
          file_name: string
          id: string
          storage_path: string
          uploaded_by: string
        }
        Insert: {
          created_at?: string
          extracted_text?: string | null
          file_name: string
          id?: string
          storage_path: string
          uploaded_by: string
        }
        Update: {
          created_at?: string
          extracted_text?: string | null
          file_name?: string
          id?: string
          storage_path?: string
          uploaded_by?: string
        }
        Relationships: []
      }
      ai_settings: {
        Row: {
          id: string
          key: string
          updated_at: string
          value: string
        }
        Insert: {
          id?: string
          key: string
          updated_at?: string
          value?: string
        }
        Update: {
          id?: string
          key?: string
          updated_at?: string
          value?: string
        }
        Relationships: []
      }
      audit_events: {
        Row: {
          action: string
          created_at: string
          id: string
          lead_id: string | null
          metadata: Json | null
          user_id: string | null
        }
        Insert: {
          action: string
          created_at?: string
          id?: string
          lead_id?: string | null
          metadata?: Json | null
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          id?: string
          lead_id?: string | null
          metadata?: Json | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_events_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "audit_events_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      calendar_events: {
        Row: {
          assignee_id: string | null
          color: string | null
          created_at: string
          created_by: string
          description: string | null
          end_time: string | null
          event_date: string
          event_time: string | null
          event_type: string
          id: string
          location: string | null
          recurrence_days: number[] | null
          recurrence_end_date: string | null
          recurrence_group_id: string | null
          recurrence_interval: number | null
          recurrence_type: string | null
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          assignee_id?: string | null
          color?: string | null
          created_at?: string
          created_by: string
          description?: string | null
          end_time?: string | null
          event_date: string
          event_time?: string | null
          event_type?: string
          id?: string
          location?: string | null
          recurrence_days?: number[] | null
          recurrence_end_date?: string | null
          recurrence_group_id?: string | null
          recurrence_interval?: number | null
          recurrence_type?: string | null
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          assignee_id?: string | null
          color?: string | null
          created_at?: string
          created_by?: string
          description?: string | null
          end_time?: string | null
          event_date?: string
          event_time?: string | null
          event_type?: string
          id?: string
          location?: string | null
          recurrence_days?: number[] | null
          recurrence_end_date?: string | null
          recurrence_group_id?: string | null
          recurrence_interval?: number | null
          recurrence_type?: string | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_events_assignee_id_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendar_events_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      corretor_lead_preferences: {
        Row: {
          active: boolean
          created_at: string
          id: string
          keyword: string
          match_campaign: boolean
          match_property_code: boolean
          priority: number
          user_id: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          keyword: string
          match_campaign?: boolean
          match_property_code?: boolean
          priority?: number
          user_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          keyword?: string
          match_campaign?: boolean
          match_property_code?: boolean
          priority?: number
          user_id?: string
        }
        Relationships: []
      }
      corretor_presence: {
        Row: {
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "corretor_presence_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_quota: {
        Row: {
          base_limit: number
          bonus_limit: number
          created_at: string
          date: string
          id: string
          penalty_applied: boolean
          released_count: number
          updated_at: string
          user_id: string
        }
        Insert: {
          base_limit?: number
          bonus_limit?: number
          created_at?: string
          date: string
          id?: string
          penalty_applied?: boolean
          released_count?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          base_limit?: number
          bonus_limit?: number
          created_at?: string
          date?: string
          id?: string
          penalty_applied?: boolean
          released_count?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "daily_quota_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      gamification_settings: {
        Row: {
          id: string
          key: string
          updated_at: string
          value: Json
        }
        Insert: {
          id?: string
          key: string
          updated_at?: string
          value?: Json
        }
        Update: {
          id?: string
          key?: string
          updated_at?: string
          value?: Json
        }
        Relationships: []
      }
      greatpages_mappings: {
        Row: {
          active: boolean
          campaign: string | null
          created_at: string
          id: string
          label: string
          page_id: string | null
          property_code: string | null
          source: string
          transaction_type: string | null
          updated_at: string
          url_pattern: string | null
        }
        Insert: {
          active?: boolean
          campaign?: string | null
          created_at?: string
          id?: string
          label: string
          page_id?: string | null
          property_code?: string | null
          source?: string
          transaction_type?: string | null
          updated_at?: string
          url_pattern?: string | null
        }
        Update: {
          active?: boolean
          campaign?: string | null
          created_at?: string
          id?: string
          label?: string
          page_id?: string | null
          property_code?: string | null
          source?: string
          transaction_type?: string | null
          updated_at?: string
          url_pattern?: string | null
        }
        Relationships: []
      }
      imoview_properties: {
        Row: {
          address: string | null
          area: number | null
          bathrooms: number | null
          bedrooms: number | null
          city: string | null
          created_at: string
          details: Json | null
          id: string
          imoview_code: string
          neighborhood: string | null
          parking_spots: number | null
          photos: Json | null
          price: number | null
          property_type: string | null
          state: string | null
          status: string
          synced_at: string
          transaction_type: string | null
          updated_at: string
        }
        Insert: {
          address?: string | null
          area?: number | null
          bathrooms?: number | null
          bedrooms?: number | null
          city?: string | null
          created_at?: string
          details?: Json | null
          id?: string
          imoview_code: string
          neighborhood?: string | null
          parking_spots?: number | null
          photos?: Json | null
          price?: number | null
          property_type?: string | null
          state?: string | null
          status?: string
          synced_at?: string
          transaction_type?: string | null
          updated_at?: string
        }
        Update: {
          address?: string | null
          area?: number | null
          bathrooms?: number | null
          bedrooms?: number | null
          city?: string | null
          created_at?: string
          details?: Json | null
          id?: string
          imoview_code?: string
          neighborhood?: string | null
          parking_spots?: number | null
          photos?: Json | null
          price?: number | null
          property_type?: string | null
          state?: string | null
          status?: string
          synced_at?: string
          transaction_type?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      imoview_sync_map: {
        Row: {
          entity_type: string
          id: string
          imoview_id: string
          local_id: string
          metadata: Json | null
          synced_at: string
        }
        Insert: {
          entity_type: string
          id?: string
          imoview_id: string
          local_id: string
          metadata?: Json | null
          synced_at?: string
        }
        Update: {
          entity_type?: string
          id?: string
          imoview_id?: string
          local_id?: string
          metadata?: Json | null
          synced_at?: string
        }
        Relationships: []
      }
      integration_imoview_settings: {
        Row: {
          created_at: string
          enabled: boolean
          field_mapping: Json | null
          id: string
          lookup_before_distribution_enabled: boolean
          updated_at: string
        }
        Insert: {
          created_at?: string
          enabled?: boolean
          field_mapping?: Json | null
          id?: string
          lookup_before_distribution_enabled?: boolean
          updated_at?: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          field_mapping?: Json | null
          id?: string
          lookup_before_distribution_enabled?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      integration_jobs: {
        Row: {
          attempts: number
          created_at: string
          id: string
          last_error: string | null
          next_retry_at: string | null
          payload: Json | null
          status: string
          type: string
          updated_at: string
        }
        Insert: {
          attempts?: number
          created_at?: string
          id?: string
          last_error?: string | null
          next_retry_at?: string | null
          payload?: Json | null
          status?: string
          type: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          id?: string
          last_error?: string | null
          next_retry_at?: string | null
          payload?: Json | null
          status?: string
          type?: string
          updated_at?: string
        }
        Relationships: []
      }
      integration_sync_logs: {
        Row: {
          error_details: Json | null
          finished_at: string | null
          id: string
          integration: string
          items_created: number
          items_errored: number
          items_processed: number
          items_updated: number
          started_at: string
          status: string
          triggered_by: string | null
        }
        Insert: {
          error_details?: Json | null
          finished_at?: string | null
          id?: string
          integration?: string
          items_created?: number
          items_errored?: number
          items_processed?: number
          items_updated?: number
          started_at?: string
          status?: string
          triggered_by?: string | null
        }
        Update: {
          error_details?: Json | null
          finished_at?: string | null
          id?: string
          integration?: string
          items_created?: number
          items_errored?: number
          items_processed?: number
          items_updated?: number
          started_at?: string
          status?: string
          triggered_by?: string | null
        }
        Relationships: []
      }
      lead_assignments: {
        Row: {
          active: boolean
          assigned_at: string
          id: string
          lead_id: string
          user_id: string
        }
        Insert: {
          active?: boolean
          assigned_at?: string
          id?: string
          lead_id: string
          user_id: string
        }
        Update: {
          active?: boolean
          assigned_at?: string
          id?: string
          lead_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_assignments_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_assignments_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      lead_tasks: {
        Row: {
          completed_at: string | null
          created_at: string
          id: string
          lead_id: string
          payload: Json | null
          required_day_offset: number
          status: string
          task_type: string
          updated_at: string
          user_id: string
        }
        Insert: {
          completed_at?: string | null
          created_at?: string
          id?: string
          lead_id: string
          payload?: Json | null
          required_day_offset?: number
          status?: string
          task_type: string
          updated_at?: string
          user_id: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          id?: string
          lead_id?: string
          payload?: Json | null
          required_day_offset?: number
          status?: string
          task_type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lead_tasks_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lead_tasks_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      leads: {
        Row: {
          ad_set: string | null
          ai_suggested_properties: Json | null
          assigned_to: string | null
          campaign: string | null
          cpl: number | null
          created_at: string
          email: string | null
          first_contact_at: string | null
          first_message: string | null
          id: string
          lead_category: string | null
          lead_tags: string[] | null
          name: string
          notes: string | null
          objection: string | null
          phone: string | null
          price_range: string | null
          property_code: string | null
          qualified_at: string | null
          region: string | null
          source: string
          source_channel: string | null
          status: string
          updated_at: string
          whatsapp_instance: string | null
          whatsapp_remote_jid: string | null
        }
        Insert: {
          ad_set?: string | null
          ai_suggested_properties?: Json | null
          assigned_to?: string | null
          campaign?: string | null
          cpl?: number | null
          created_at?: string
          email?: string | null
          first_contact_at?: string | null
          first_message?: string | null
          id?: string
          lead_category?: string | null
          lead_tags?: string[] | null
          name: string
          notes?: string | null
          objection?: string | null
          phone?: string | null
          price_range?: string | null
          property_code?: string | null
          qualified_at?: string | null
          region?: string | null
          source?: string
          source_channel?: string | null
          status?: string
          updated_at?: string
          whatsapp_instance?: string | null
          whatsapp_remote_jid?: string | null
        }
        Update: {
          ad_set?: string | null
          ai_suggested_properties?: Json | null
          assigned_to?: string | null
          campaign?: string | null
          cpl?: number | null
          created_at?: string
          email?: string | null
          first_contact_at?: string | null
          first_message?: string | null
          id?: string
          lead_category?: string | null
          lead_tags?: string[] | null
          name?: string
          notes?: string | null
          objection?: string | null
          phone?: string | null
          price_range?: string | null
          property_code?: string | null
          qualified_at?: string | null
          region?: string | null
          source?: string
          source_channel?: string | null
          status?: string
          updated_at?: string
          whatsapp_instance?: string | null
          whatsapp_remote_jid?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "leads_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      marketing_assets: {
        Row: {
          card_id: string
          created_at: string
          file_name: string
          id: string
          mime_type: string
          storage_path: string
          uploaded_by: string
        }
        Insert: {
          card_id: string
          created_at?: string
          file_name: string
          id?: string
          mime_type: string
          storage_path: string
          uploaded_by: string
        }
        Update: {
          card_id?: string
          created_at?: string
          file_name?: string
          id?: string
          mime_type?: string
          storage_path?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "marketing_assets_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "marketing_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketing_assets_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      marketing_cards: {
        Row: {
          assignee_id: string | null
          channel: string
          created_at: string
          description: string | null
          due_date: string | null
          id: string
          lead_id: string | null
          priority: string
          property_code: string | null
          requester_id: string
          status: string
          tags: string[] | null
          title: string
          type: string
          updated_at: string
        }
        Insert: {
          assignee_id?: string | null
          channel?: string
          created_at?: string
          description?: string | null
          due_date?: string | null
          id?: string
          lead_id?: string | null
          priority?: string
          property_code?: string | null
          requester_id: string
          status?: string
          tags?: string[] | null
          title: string
          type?: string
          updated_at?: string
        }
        Update: {
          assignee_id?: string | null
          channel?: string
          created_at?: string
          description?: string | null
          due_date?: string | null
          id?: string
          lead_id?: string | null
          priority?: string
          property_code?: string | null
          requester_id?: string
          status?: string
          tags?: string[] | null
          title?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "marketing_cards_assignee_id_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketing_cards_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketing_cards_requester_id_fkey"
            columns: ["requester_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      marketing_comments: {
        Row: {
          card_id: string
          created_at: string
          id: string
          message: string
          user_id: string
        }
        Insert: {
          card_id: string
          created_at?: string
          id?: string
          message: string
          user_id: string
        }
        Update: {
          card_id?: string
          created_at?: string
          id?: string
          message?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "marketing_comments_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "marketing_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketing_comments_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      marketing_score_events: {
        Row: {
          card_id: string | null
          created_at: string
          id: string
          points: number
          reason: string
          task_id: string | null
          user_id: string
        }
        Insert: {
          card_id?: string | null
          created_at?: string
          id?: string
          points: number
          reason: string
          task_id?: string | null
          user_id: string
        }
        Update: {
          card_id?: string | null
          created_at?: string
          id?: string
          points?: number
          reason?: string
          task_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "marketing_score_events_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "marketing_cards"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketing_score_events_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "marketing_tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketing_score_events_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      marketing_scores: {
        Row: {
          level: number
          streak: number
          total_points: number
          updated_at: string
          user_id: string
        }
        Insert: {
          level?: number
          streak?: number
          total_points?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          level?: number
          streak?: number
          total_points?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "marketing_scores_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      marketing_settings: {
        Row: {
          key: string
          updated_at: string
          value: Json
        }
        Insert: {
          key: string
          updated_at?: string
          value?: Json
        }
        Update: {
          key?: string
          updated_at?: string
          value?: Json
        }
        Relationships: []
      }
      marketing_tasks: {
        Row: {
          assignee_id: string | null
          card_id: string
          completed_at: string | null
          created_at: string
          due_date: string | null
          id: string
          payload: Json | null
          status: string
          task_type: string
          title: string
          updated_at: string
        }
        Insert: {
          assignee_id?: string | null
          card_id: string
          completed_at?: string | null
          created_at?: string
          due_date?: string | null
          id?: string
          payload?: Json | null
          status?: string
          task_type?: string
          title: string
          updated_at?: string
        }
        Update: {
          assignee_id?: string | null
          card_id?: string
          completed_at?: string | null
          created_at?: string
          due_date?: string | null
          id?: string
          payload?: Json | null
          status?: string
          task_type?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "marketing_tasks_assignee_id_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketing_tasks_card_id_fkey"
            columns: ["card_id"]
            isOneToOne: false
            referencedRelation: "marketing_cards"
            referencedColumns: ["id"]
          },
        ]
      }
      meta_campaigns: {
        Row: {
          ad_id: string | null
          ad_name: string | null
          adset_id: string | null
          adset_name: string | null
          campaign_id: string | null
          campaign_name: string | null
          clicks: number | null
          cost_per_lead: number | null
          created_at: string
          date_start: string | null
          date_stop: string | null
          id: string
          impressions: number | null
          leads_count: number | null
          messaging_conversations: number | null
          raw_insights: Json | null
          spend: number | null
          synced_at: string
          updated_at: string
        }
        Insert: {
          ad_id?: string | null
          ad_name?: string | null
          adset_id?: string | null
          adset_name?: string | null
          campaign_id?: string | null
          campaign_name?: string | null
          clicks?: number | null
          cost_per_lead?: number | null
          created_at?: string
          date_start?: string | null
          date_stop?: string | null
          id?: string
          impressions?: number | null
          leads_count?: number | null
          messaging_conversations?: number | null
          raw_insights?: Json | null
          spend?: number | null
          synced_at?: string
          updated_at?: string
        }
        Update: {
          ad_id?: string | null
          ad_name?: string | null
          adset_id?: string | null
          adset_name?: string | null
          campaign_id?: string | null
          campaign_name?: string | null
          clicks?: number | null
          cost_per_lead?: number | null
          created_at?: string
          date_start?: string | null
          date_stop?: string | null
          id?: string
          impressions?: number | null
          leads_count?: number | null
          messaging_conversations?: number | null
          raw_insights?: Json | null
          spend?: number | null
          synced_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      meta_catalog_sync_log: {
        Row: {
          catalog_id: string
          created_at: string
          details: Json | null
          id: string
          properties_errors: number
          properties_sent: number
          status: string
        }
        Insert: {
          catalog_id: string
          created_at?: string
          details?: Json | null
          id?: string
          properties_errors?: number
          properties_sent?: number
          status?: string
        }
        Update: {
          catalog_id?: string
          created_at?: string
          details?: Json | null
          id?: string
          properties_errors?: number
          properties_sent?: number
          status?: string
        }
        Relationships: []
      }
      meta_conversion_log: {
        Row: {
          created_at: string
          event_name: string
          id: string
          lead_id: string | null
          payload: Json | null
          response: Json | null
          status: string
        }
        Insert: {
          created_at?: string
          event_name: string
          id?: string
          lead_id?: string | null
          payload?: Json | null
          response?: Json | null
          status?: string
        }
        Update: {
          created_at?: string
          event_name?: string
          id?: string
          lead_id?: string | null
          payload?: Json | null
          response?: Json | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "meta_conversion_log_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_settings: {
        Row: {
          id: string
          key: string
          updated_at: string
          value: Json
        }
        Insert: {
          id?: string
          key: string
          updated_at?: string
          value?: Json
        }
        Update: {
          id?: string
          key?: string
          updated_at?: string
          value?: Json
        }
        Relationships: []
      }
      objection_categories: {
        Row: {
          active: boolean
          created_at: string
          description: string | null
          id: string
          label: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          description?: string | null
          id?: string
          label: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          description?: string | null
          id?: string
          label?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      phone_blacklist: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          label: string | null
          phone: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          label?: string | null
          phone: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          label?: string | null
          phone?: string
        }
        Relationships: [
          {
            foreignKeyName: "phone_blacklist_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          creci: string | null
          department: string
          distribution_priority: number | null
          email: string | null
          id: string
          name: string
          phone: string | null
          receives_leads: boolean
          updated_at: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          creci?: string | null
          department?: string
          distribution_priority?: number | null
          email?: string | null
          id: string
          name: string
          phone?: string | null
          receives_leads?: boolean
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          creci?: string | null
          department?: string
          distribution_priority?: number | null
          email?: string | null
          id?: string
          name?: string
          phone?: string | null
          receives_leads?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      property_list_visits: {
        Row: {
          client_name: string
          client_phone: string
          created_at: string
          id: string
          list_id: string
          message: string | null
          preferred_date: string | null
          property_code: string
        }
        Insert: {
          client_name: string
          client_phone: string
          created_at?: string
          id?: string
          list_id: string
          message?: string | null
          preferred_date?: string | null
          property_code: string
        }
        Update: {
          client_name?: string
          client_phone?: string
          created_at?: string
          id?: string
          list_id?: string
          message?: string | null
          preferred_date?: string | null
          property_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "property_list_visits_list_id_fkey"
            columns: ["list_id"]
            isOneToOne: false
            referencedRelation: "property_lists"
            referencedColumns: ["id"]
          },
        ]
      }
      property_lists: {
        Row: {
          agent_id: string
          created_at: string
          id: string
          lead_id: string | null
          property_codes: string[]
          slug: string
          title: string
        }
        Insert: {
          agent_id: string
          created_at?: string
          id?: string
          lead_id?: string | null
          property_codes?: string[]
          slug: string
          title: string
        }
        Update: {
          agent_id?: string
          created_at?: string
          id?: string
          lead_id?: string | null
          property_codes?: string[]
          slug?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "property_lists_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "property_lists_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          p256dh: string
          updated_at: string
          user_id: string
        }
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          p256dh: string
          updated_at?: string
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          p256dh?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ranking_snapshots: {
        Row: {
          created_at: string
          first_messages: number
          followups: number
          id: string
          level: number
          objections: number
          period_month: number
          period_year: number
          proposals: number
          rank_position: number
          tasks_done: number
          total_points: number
          user_id: string
          visits: number
          wins: number
        }
        Insert: {
          created_at?: string
          first_messages?: number
          followups?: number
          id?: string
          level?: number
          objections?: number
          period_month: number
          period_year: number
          proposals?: number
          rank_position?: number
          tasks_done?: number
          total_points?: number
          user_id: string
          visits?: number
          wins?: number
        }
        Update: {
          created_at?: string
          first_messages?: number
          followups?: number
          id?: string
          level?: number
          objections?: number
          period_month?: number
          period_year?: number
          proposals?: number
          rank_position?: number
          tasks_done?: number
          total_points?: number
          user_id?: string
          visits?: number
          wins?: number
        }
        Relationships: [
          {
            foreignKeyName: "ranking_snapshots_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      sales: {
        Row: {
          agency_split_mode: string
          agency_split_pct: number
          agency_split_value: number
          agent_split_mode: string
          agent_split_pct: number
          agent_split_value: number
          commission_mode: string
          commission_pct: number
          commission_value: number
          created_at: string
          created_by: string
          id: string
          lead_id: string | null
          notes: string | null
          partner_name: string | null
          partner_split_mode: string
          partner_split_pct: number
          partner_split_value: number
          primary_agent_id: string
          property_code: string
          sale_date: string
          sale_value: number
          secondary_agent_id: string | null
          secondary_split_mode: string
          secondary_split_pct: number
          secondary_split_value: number
          updated_at: string
        }
        Insert: {
          agency_split_mode?: string
          agency_split_pct?: number
          agency_split_value?: number
          agent_split_mode?: string
          agent_split_pct?: number
          agent_split_value?: number
          commission_mode?: string
          commission_pct?: number
          commission_value?: number
          created_at?: string
          created_by: string
          id?: string
          lead_id?: string | null
          notes?: string | null
          partner_name?: string | null
          partner_split_mode?: string
          partner_split_pct?: number
          partner_split_value?: number
          primary_agent_id: string
          property_code: string
          sale_date?: string
          sale_value: number
          secondary_agent_id?: string | null
          secondary_split_mode?: string
          secondary_split_pct?: number
          secondary_split_value?: number
          updated_at?: string
        }
        Update: {
          agency_split_mode?: string
          agency_split_pct?: number
          agency_split_value?: number
          agent_split_mode?: string
          agent_split_pct?: number
          agent_split_value?: number
          commission_mode?: string
          commission_pct?: number
          commission_value?: number
          created_at?: string
          created_by?: string
          id?: string
          lead_id?: string | null
          notes?: string | null
          partner_name?: string | null
          partner_split_mode?: string
          partner_split_pct?: number
          partner_split_value?: number
          primary_agent_id?: string
          property_code?: string
          sale_date?: string
          sale_value?: number
          secondary_agent_id?: string | null
          secondary_split_mode?: string
          secondary_split_pct?: number
          secondary_split_value?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sales_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_primary_agent_id_fkey"
            columns: ["primary_agent_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_secondary_agent_id_fkey"
            columns: ["secondary_agent_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      score_events: {
        Row: {
          created_at: string
          id: string
          lead_id: string | null
          points: number
          reason: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          lead_id?: string | null
          points: number
          reason: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          lead_id?: string | null
          points?: number
          reason?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "score_events_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "score_events_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      whatsapp_auto_replies: {
        Row: {
          created_at: string
          delay_minutes: number
          id: string
          is_active: boolean
          priority: number
          reply_message: string
          rule_type: string
          trigger_keywords: string[] | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          delay_minutes?: number
          id?: string
          is_active?: boolean
          priority?: number
          reply_message: string
          rule_type?: string
          trigger_keywords?: string[] | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          delay_minutes?: number
          id?: string
          is_active?: boolean
          priority?: number
          reply_message?: string
          rule_type?: string
          trigger_keywords?: string[] | null
          updated_at?: string
        }
        Relationships: []
      }
      whatsapp_campaign_tags: {
        Row: {
          ad_name: string | null
          ad_platform: string
          campaign_name: string | null
          created_at: string
          id: string
          is_active: boolean
          label: string
          match_keywords: string[]
          match_mode: string
          priority: number
          updated_at: string
        }
        Insert: {
          ad_name?: string | null
          ad_platform?: string
          campaign_name?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          label: string
          match_keywords?: string[]
          match_mode?: string
          priority?: number
          updated_at?: string
        }
        Update: {
          ad_name?: string | null
          ad_platform?: string
          campaign_name?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          label?: string
          match_keywords?: string[]
          match_mode?: string
          priority?: number
          updated_at?: string
        }
        Relationships: []
      }
      whatsapp_conversations: {
        Row: {
          assigned_to: string | null
          created_at: string
          first_inbound_at: string | null
          id: string
          instance_name: string
          last_message_at: string | null
          lead_id: string | null
          phone: string | null
          push_name: string | null
          remote_jid: string
          source_context: Json | null
          status: string
          tags: string[]
          updated_at: string
        }
        Insert: {
          assigned_to?: string | null
          created_at?: string
          first_inbound_at?: string | null
          id?: string
          instance_name: string
          last_message_at?: string | null
          lead_id?: string | null
          phone?: string | null
          push_name?: string | null
          remote_jid: string
          source_context?: Json | null
          status?: string
          tags?: string[]
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          created_at?: string
          first_inbound_at?: string | null
          id?: string
          instance_name?: string
          last_message_at?: string | null
          lead_id?: string | null
          phone?: string | null
          push_name?: string | null
          remote_jid?: string
          source_context?: Json | null
          status?: string
          tags?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_conversations_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_conversations_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_instances: {
        Row: {
          connection_state: string | null
          created_at: string
          created_by: string | null
          id: string
          instance_name: string
          is_active: boolean
          last_seen_at: string | null
          owner_jid: string | null
          profile_name: string | null
          profile_picture_url: string | null
          status: string
          updated_at: string
          webhook_enabled: boolean
          webhook_url: string | null
          zapi_client_token: string | null
          zapi_instance_id: string | null
          zapi_token: string | null
        }
        Insert: {
          connection_state?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          instance_name: string
          is_active?: boolean
          last_seen_at?: string | null
          owner_jid?: string | null
          profile_name?: string | null
          profile_picture_url?: string | null
          status?: string
          updated_at?: string
          webhook_enabled?: boolean
          webhook_url?: string | null
          zapi_client_token?: string | null
          zapi_instance_id?: string | null
          zapi_token?: string | null
        }
        Update: {
          connection_state?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          instance_name?: string
          is_active?: boolean
          last_seen_at?: string | null
          owner_jid?: string | null
          profile_name?: string | null
          profile_picture_url?: string | null
          status?: string
          updated_at?: string
          webhook_enabled?: boolean
          webhook_url?: string | null
          zapi_client_token?: string | null
          zapi_instance_id?: string | null
          zapi_token?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_instances_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_messages: {
        Row: {
          created_at: string
          from_me: boolean
          id: string
          instance_name: string
          lead_id: string | null
          message_id: string
          message_text: string | null
          message_timestamp: string | null
          message_type: string | null
          phone: string | null
          processed: boolean
          push_name: string | null
          raw_payload: Json
          remote_jid: string
        }
        Insert: {
          created_at?: string
          from_me?: boolean
          id?: string
          instance_name: string
          lead_id?: string | null
          message_id: string
          message_text?: string | null
          message_timestamp?: string | null
          message_type?: string | null
          phone?: string | null
          processed?: boolean
          push_name?: string | null
          raw_payload?: Json
          remote_jid: string
        }
        Update: {
          created_at?: string
          from_me?: boolean
          id?: string
          instance_name?: string
          lead_id?: string | null
          message_id?: string
          message_text?: string | null
          message_timestamp?: string | null
          message_type?: string | null
          phone?: string | null
          processed?: boolean
          push_name?: string | null
          raw_payload?: Json
          remote_jid?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_messages_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_scheduled_messages: {
        Row: {
          created_at: string
          error: string | null
          id: string
          instance_name: string
          lead_id: string | null
          message: string
          phone: string
          remote_jid: string | null
          rule_id: string | null
          scheduled_at: string
          sent_at: string | null
          status: string
        }
        Insert: {
          created_at?: string
          error?: string | null
          id?: string
          instance_name: string
          lead_id?: string | null
          message: string
          phone: string
          remote_jid?: string | null
          rule_id?: string | null
          scheduled_at: string
          sent_at?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          error?: string | null
          id?: string
          instance_name?: string
          lead_id?: string | null
          message?: string
          phone?: string
          remote_jid?: string | null
          rule_id?: string | null
          scheduled_at?: string
          sent_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_scheduled_messages_lead_id_fkey"
            columns: ["lead_id"]
            isOneToOne: false
            referencedRelation: "leads"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_scheduled_messages_rule_id_fkey"
            columns: ["rule_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_auto_replies"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_tag_rules: {
        Row: {
          add_tags: string[]
          contains_any: string[]
          created_at: string
          id: string
          is_active: boolean
          priority: number
          rule_name: string
        }
        Insert: {
          add_tags: string[]
          contains_any: string[]
          created_at?: string
          id?: string
          is_active?: boolean
          priority?: number
          rule_name: string
        }
        Update: {
          add_tags?: string[]
          contains_any?: string[]
          created_at?: string
          id?: string
          is_active?: boolean
          priority?: number
          rule_name?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      assign_lead_to_imoview_agent: {
        Args: {
          p_imoview_codigocliente?: string
          p_imoview_corretor_codigo?: string
          p_imoview_corretor_nome?: string
          p_lead_id: string
          p_user_id: string
        }
        Returns: Json
      }
      auto_distribute_lead: { Args: { p_lead_id: string }; Returns: Json }
      calculate_bonus_for_user: {
        Args: { _date: string; _user_id: string }
        Returns: number
      }
      calculate_level: { Args: { p_points: number }; Returns: number }
      calculate_marketing_level: { Args: { p_points: number }; Returns: number }
      can_receive_lead: { Args: { _user_id: string }; Returns: boolean }
      create_marketing_request_with_tasks: {
        Args: {
          p_assignee_id?: string
          p_channel?: string
          p_description?: string
          p_due_date?: string
          p_lead_id?: string
          p_priority?: string
          p_property_code?: string
          p_tags?: string[]
          p_tasks?: Json
          p_title: string
          p_type?: string
        }
        Returns: string
      }
      create_sale_with_lead: {
        Args: { p_new_lead?: Json; p_sale_data: Json }
        Returns: Json
      }
      distribute_pool_leads: { Args: never; Returns: Json }
      get_or_create_daily_quota: {
        Args: { _date: string; _user_id: string }
        Returns: {
          base_limit: number
          bonus_limit: number
          created_at: string
          date: string
          id: string
          penalty_applied: boolean
          released_count: number
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "daily_quota"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      get_stuck_pool_leads: {
        Args: never
        Returns: {
          assignment_count: number
          created_at: string
          id: string
          name: string
          phone: string
          source: string
        }[]
      }
      get_task_points: { Args: { p_task_type: string }; Returns: number }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_card_requester: { Args: { _card_id: string }; Returns: boolean }
      is_list_owner: { Args: { _list_id: string }; Returns: boolean }
      is_marketing_lead_user: { Args: { _user_id: string }; Returns: boolean }
      is_marketing_user: { Args: { _user_id: string }; Returns: boolean }
      redistribute_paused_agent_leads: {
        Args: { p_agent_id: string }
        Returns: Json
      }
      release_next_lead: { Args: { p_user_id: string }; Returns: Json }
      rollback_quota_for_category: {
        Args: { _category: string; _lead_id: string; _user_id: string }
        Returns: undefined
      }
      transfer_lead: {
        Args: {
          p_by_user_id: string
          p_lead_id: string
          p_to_name?: string
          p_to_user_id: string
        }
        Returns: Json
      }
    }
    Enums: {
      app_role: "admin" | "corretor" | "marketing" | "marketing_lead"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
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
      app_role: ["admin", "corretor", "marketing", "marketing_lead"],
    },
  },
} as const
