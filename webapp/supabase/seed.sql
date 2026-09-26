-- ==============================================================================
-- StockFlow - Realistic Enterprise Seed Data (Fictional Tech Organization)
-- ==============================================================================

DO $$
DECLARE
    org_id UUID := '00000000-0000-4000-a000-000000000001';
    admin_id UUID := '00000000-0000-4000-a000-000000000010';
    cat_computers UUID := gen_random_uuid();
    cat_displays UUID := gen_random_uuid();
    cat_networking UUID := gen_random_uuid();
    cat_peripherals UUID := gen_random_uuid();
    cat_storage UUID := gen_random_uuid();
    cat_cabling UUID := gen_random_uuid();
    
    sup_dell UUID := gen_random_uuid();
    sup_cisco UUID := gen_random_uuid();
    sup_logitech UUID := gen_random_uuid();
    sup_samsung UUID := gen_random_uuid();
    sup_anker UUID := gen_random_uuid();

    loc_main UUID := gen_random_uuid();
    loc_west UUID := gen_random_uuid();
    loc_lab UUID := gen_random_uuid();
    loc_staging UUID := gen_random_uuid();
BEGIN
    -- 1. Insert Org
    INSERT INTO public.organizations (id, name, slug, currency, default_reorder_level)
    VALUES (org_id, 'Acme Logistics & Technology Corp', 'acme-tech', 'USD', 10)
    ON CONFLICT (id) DO NOTHING;

    -- 2. Categories
    INSERT INTO public.categories (id, organization_id, name, description) VALUES
    (cat_computers, org_id, 'Laptops & Workstations', 'Enterprise notebooks, mobile workstations, and mini PCs'),
    (cat_displays, org_id, 'Monitors & Displays', 'UltraWide, 4K UHD, and portable productivity monitors'),
    (cat_networking, org_id, 'Networking & Infrastructure', 'Managed switches, Wi-Fi 6E/7 access points, and gateway routers'),
    (cat_peripherals, org_id, 'Peripherals & Input', 'Ergonomic mechanical keyboards, precision mice, and webcams'),
    (cat_storage, org_id, 'Storage Drives & NVMe', 'Enterprise PCIe 4.0/5.0 NVMe SSDs, NAS HDDs, and backup units'),
    (cat_cabling, org_id, 'Cables & Adapters', 'Cat6A patch cables, Thunderbolt 4 cables, and USB-C docks')
    ON CONFLICT DO NOTHING;

    -- 3. Suppliers
    INSERT INTO public.suppliers (id, organization_id, name, contact_name, email, phone, website, address) VALUES
    (sup_dell, org_id, 'Dell Premier Enterprise', 'Marcus Vance', 'enterprise-sales@dell-sample.com', '+1-800-456-3355', 'https://dell.com', 'One Dell Way, Round Rock, TX 78682'),
    (sup_cisco, org_id, 'Cisco Systems Commercial', 'Elena Rostova', 'partnerships@cisco-sample.com', '+1-408-526-4000', 'https://cisco.com', '170 West Tasman Dr., San Jose, CA 95134'),
    (sup_logitech, org_id, 'Logitech B2B Solutions', 'David Kim', 'b2b-fulfillment@logitech-sample.com', '+1-510-795-8500', 'https://logitech.com', '7700 Gateway Blvd, Newark, CA 94560'),
    (sup_samsung, org_id, 'Samsung Electronics Semiconductor', 'Sarah Jenkins', 'enterprise-storage@samsung-sample.com', '+1-800-726-7864', 'https://samsung.com', '85 Challenger Rd, Ridgefield Park, NJ 07660'),
    (sup_anker, org_id, 'Anker Work & Charging', 'Carlos Gomez', 'direct-supply@anker-sample.com', '+1-800-988-7973', 'https://anker.com', '9155 Archibald Ave, Rancho Cucamonga, CA 91730')
    ON CONFLICT DO NOTHING;

    -- 4. Locations
    INSERT INTO public.locations (id, organization_id, name, code, address, description) VALUES
    (loc_main, org_id, 'Central Fulfillment Warehouse', 'WH-MAIN-01', '1240 Industrial Pkwy, Bldg A, Austin, TX 78744', 'Primary central inventory hub with climate control'),
    (loc_west, org_id, 'West Coast Regional Depot', 'WH-WEST-02', '890 Logistics Way, Reno, NV 89502', 'Rapid shipping depot serving Pacific region'),
    (loc_lab, org_id, 'Engineering QA Lab', 'LAB-ENG-03', '450 Innovation Blvd, Floor 3, San Jose, CA 95110', 'Active testing, staging, and RMA inspection'),
    (loc_staging, org_id, 'Staging & Transit Bay', 'STG-BAY-04', '1240 Industrial Pkwy, Dock 4, Austin, TX 78744', 'Cross-docking and outgoing shipment staging')
    ON CONFLICT DO NOTHING;

    -- 5. Products
    INSERT INTO public.products (organization_id, sku, barcode, name, description, category_id, supplier_id, location_id, unit, cost, selling_price, quantity, reorder_level, reorder_quantity, status) VALUES
    (org_id, 'LAP-DELL-XPS15', '0884116418892', 'Dell XPS 15 9530 (i9/32GB/1TB)', 'High-performance workstation notebook with RTX 4070 and OLED display', cat_computers, sup_dell, loc_main, 'units', 1850.00, 2399.00, 24, 8, 15, 'active'),
    (org_id, 'LAP-THINK-T14', '0195892048911', 'Lenovo ThinkPad T14s Gen 4 (AMD Ryzen 7)', 'Durable enterprise laptop with 32GB LPDDR5x and LTE WWAN module', cat_computers, sup_dell, loc_west, 'units', 1120.00, 1499.00, 4, 10, 20, 'active'),
    (org_id, 'MON-DELL-U2723QE', '0884116405236', 'Dell UltraSharp 27" 4K USB-C Hub Monitor', 'IPS Black technology with 90W USB-C power delivery and RJ45 Ethernet hub', cat_displays, sup_dell, loc_main, 'units', 440.00, 579.00, 18, 6, 12, 'active'),
    (org_id, 'MON-SAMS-VIEW34', '0887276701140', 'Samsung ViewFinity S6 34" Curved WQHD', 'Ultrawide 21:9 display with built-in KVM switch and HDR10', cat_displays, sup_samsung, loc_west, 'units', 360.00, 499.00, 0, 5, 10, 'active'),
    (org_id, 'NET-CIS-C9200-24P', '0882658931248', 'Cisco Catalyst 9200L 24-Port PoE+ Switch', 'Layer 3 enterprise edge switch with 370W PoE budget and 4x 10G uplinks', cat_networking, sup_cisco, loc_main, 'units', 1950.00, 2650.00, 8, 4, 6, 'active'),
    (org_id, 'NET-CIS-CW9166', '0882658949823', 'Cisco Catalyst 9166 Series Wi-Fi 6E AP', 'Tri-band Wi-Fi 6E indoor access point with environmental sensors', cat_networking, sup_cisco, loc_lab, 'units', 680.00, 940.00, 2, 6, 12, 'active'),
    (org_id, 'PER-LOG-MXMSTR3S', '0097855174543', 'Logitech MX Master 3S Wireless Mouse', 'Quiet clicks, 8K DPI sensor, and MagSpeed electromagnetic scrolling', cat_peripherals, sup_logitech, loc_main, 'units', 62.00, 99.99, 45, 15, 30, 'active'),
    (org_id, 'PER-LOG-MXKEYS-S', '0097855184207', 'Logitech MX Keys S Advanced Keyboard', 'Low-profile illuminated keyboard with smart actions and multi-device flow', cat_peripherals, sup_logitech, loc_main, 'units', 75.00, 109.99, 3, 12, 25, 'active'),
    (org_id, 'STR-SAM-990PRO-2TB', '0887276711583', 'Samsung 990 PRO 2TB PCIe 4.0 M.2 NVMe', 'Sequential read up to 7,450 MB/s with custom V-NAND controller', cat_storage, sup_samsung, loc_main, 'units', 125.00, 179.99, 52, 20, 40, 'active'),
    (org_id, 'STR-SAM-990PRO-4TB', '0887276778401', 'Samsung 990 PRO 4TB PCIe 4.0 M.2 NVMe', 'High-capacity NVMe drive for engineering workstations and video caching', cat_storage, sup_samsung, loc_lab, 'units', 240.00, 329.99, 0, 8, 16, 'active'),
    (org_id, 'CAB-ANK-TB4-100W', '0194644089201', 'Anker Thunderbolt 4 Cable 2.3ft (100W/40Gbps)', 'Certified Thunderbolt 4 passive cable with 8K video & 100W fast charging', cat_cabling, sup_anker, loc_main, 'units', 19.50, 39.99, 85, 25, 50, 'active'),
    (org_id, 'CAB-CAT6A-10FT-10PK', '0194644095412', 'Cat6A Shielded Patch Cable 10ft (10-Pack)', 'Snagless shielded foiled twisted pair (S/FTP) 10GbE network cables', cat_cabling, sup_anker, loc_west, 'packs', 28.00, 49.99, 12, 10, 20, 'active')
    ON CONFLICT DO NOTHING;

END $$;
