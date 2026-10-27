# Design & Description Document: Investor Onboarding Reconfiguration (v3)

## Overview
This document outlines the **streamlined 3-Step Hierarchical Model** for the investor onboarding journey. This architecture consolidates complex workflows into three major lifecycle stages, providing investors with a clear, top-level progress view while maintaining granular visibility into sub-step milestones. 

**Key Update:** KYC/AML verification is managed externally. The portal serves as a real-time status monitor for these activities.

---

## 1. Solicitor Engagement
The initial phase focused on legal engagement and preliminary fees.

*   **Sub-Step: Engagement Letter**
    *   *Milestones:* Click here → Investor Signed → Solicitor Signed → Complete
*   **Sub-Step: Solicitor Fees**
    *   *Milestones:* Transfer Funds → Upload Confirmation → Awaiting Fund Receipt → Complete

---

## 2. Due Diligence (External Flow)
A transparent monitoring phase for compliance and regulatory checks. No in-app uploads are required from the investor.

*   **Sub-Step: KYC (Know Your Customer)**
    *   *Milestones:* 
        1. Click here
        2. Awaiting instructions from Solicitor
        3. KYC Pack Received by Solicitor
        4. KYC Pack Approved by Solicitor
        5. KYC Pack Received by Administrator
        6. KYC Pack Approved by Administrator
        7. Complete

---

## 3. Subscription & Investment Funds
The final phase covering legal commitment, capital transfer, and share issuance.

*   **Sub-Step: Subscription Letter**
    *   *Milestones:* Click here → Investor Signed → Administrator Approved → Complete
*   **Sub-Step: Investment Funds**
    *   *Milestones:* 
        1. Transfer Funds
        2. Upload Payment Confirmation
        3. Solicitor Awaiting Fund Receipt
        4. Solicitor Received Funds
        5. Solicitor Transferred Funds to Administrator
        6. Administrator Received Funds
        7. Complete
*   **Sub-Step: Share Certificate**
    *   *Milestones:* 
        1. Administrator processing Share Certificate
        2. Administrator Sent the Share Certificate
        3. Download Share Certificate

---

## Visual Concept
The proposed interface utilizes a **Multi-Column Dashboard Layout**. This approach accurately represents the simultaneous and sequential nature of the onboarding stages without the complexity of nested accordions.

### UI Features
*   **Three-Column Grid:** Each major step is represented by a dedicated column or focus panel.
*   **Real-time Status Feed:** The "Due Diligence" section provides a live feed of external milestones, showing exactly which stakeholder (Solicitor/Administrator) is currently active.
*   **Hierarchical Progress:** Top-level progress bars for each major column, with step-by-step indicator dots for granular milestones.

## Technical Foundation
*   **State-to-Column Mapping:** Backend statuses are logically grouped into the 3 columns for unified progress calculation.
*   **Read-Only Monitoring:** The Due Diligence phase is implemented as a read-only progress tracker, syncing directly with external compliance events.
