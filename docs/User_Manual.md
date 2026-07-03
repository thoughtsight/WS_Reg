# WS Register — User Manual

## Overview

This manual provides comprehensive guidance for all users of the WS Register workshop management system, including Service Advisors, Floor Supervisors, EDP Operators, and Cashier staff.

---

## Table of Contents

1. [Getting Started](#getting-started)
2. [Android App Guide](#android-app-guide)
3. [Web Portal Guide](#web-portal-guide)
4. [Role-Specific Instructions](#role-specific-instructions)
5. [Common Workflows](#common-workflows)
6. [Troubleshooting](#troubleshooting)

---

## Getting Started

### System Access

#### Android App Users
1. Download WS Register app from provided source
2. Install on your Android device
3. Open app and register with your details
4. Wait for admin approval
5. Start using the app

#### Web Portal Users
1. Open provided web portal URL
2. Sign in with your Google account
3. Access your assigned portal based on role
4. Start using portal features

### First-Time Setup

#### Service Advisors
1. Get app registration code from your supervisor
2. Enter your full name and mobile number
3. Select your workshop/client
4. Submit registration
5. Wait for admin approval notification

#### Portal Users
1. Ensure your Google account is registered in the system
2. Contact admin if you cannot access your assigned portal
3. Use your assigned portal (EDP or Cashier)

---

## Android App Guide

### Registration Process

#### Step 1: Initial Registration
1. **Full Name**: Enter your complete name as per records
2. **Mobile Number**: Enter your working mobile number
3. **App Access Code**: Get this from your supervisor
4. **Workshop**: Select your workshop from the list
5. **Register**: Tap to submit registration

#### Step 2: Approval
- Your registration goes to admin for approval
- You'll see "PENDING" status initially
- Admin will approve legitimate requests
- Try registering again after approval

### Main Dashboard

#### Navigation
- **Menu**: Access different sections
- **Add JC**: Create new Job Card
- **Refresh**: Update dashboard data
- **Logout**: Sign out of app

#### Dashboard Views
- **Card View**: Detailed cards with all JC information
- **Table View**: Compact table for quick overview
- **Toggle**: Switch between views using top-right button

#### Filters
- **Date Filter**: Select specific date or use "Today"
- **Status Filter**: Choose ALL, OPEN, or CLOSED
- **Search**: Find specific JCs quickly

#### Statistics Bar
Shows counts for current filter:
- **Total**: All JCs matching filter
- **Open**: Active JCs
- **Closed**: Completed JCs
- **Pending**: JCs awaiting delivery

### Creating Job Cards

#### Section 1: Vehicle Intake
**When**: On vehicle arrival at workshop

**Required Information**:
1. **Party Name**: Customer's full name
2. **Mobile**: Customer mobile (tap to call)
3. **Vehicle Reg/Frame**: Vehicle registration or frame number
4. **Service Type**: Select from dropdown
5. **Model Name**: Select from dropdown

**Toggle Options** (Yes/No for each):
- **VAS**: Value Added Services
- **GST Party**: GST registration status
- **EW**: Extended Warranty
- **AMC**: Annual Maintenance Contract
- **I Connect**: Connected services

**Additional Fields**:
- **Estimate**: Initial cost estimate
- **Special Note**: Floor notes or special instructions
- **Complaint**: Customer's complaint details

**Process**:
1. Fill all required fields
2. Select appropriate toggle options
3. Add estimate and notes
4. Tap "Submit & Lock Section 1"
5. JC number will be generated automatically

#### Section 2: DMS Entry
**When**: After DMS (Dealer Management System) entry

**Required Information**:
1. **DMS JC No**: Enter numeric part (prefix auto-filled)
2. **Technician**: Assign technician from dropdown
3. **JC Date**: Select service date
4. **Floor Supervisor**: Select supervisor from dropdown

**Additional Fields**:
- **Additional Estimate**: Extra costs if needed
- **Additional Est. Notes**: Details of additional work
- **Pending Reason**: Reason if vehicle not delivered same day

**Process**:
1. Enter DMS JC number
2. Assign technician and date
3. Add any additional estimates
4. Select pending reason if applicable
5. Tap "Submit & Lock Section 2"

#### Section 3: Final Inspection
**Who**: Floor Supervisor or Admin only
**When**: Before vehicle delivery

**Process**:
1. Use SupervisorActivity for final inspection
2. Review all JC details
3. Confirm vehicle is ready for delivery
4. Mark final inspection as complete

### Editing Job Cards

#### Section 1 Editing
- **Who**: Original advisor or admin
- **When**: Before Section 2 is locked
- **How**: Open JC, make changes, resubmit

#### Section 2 Editing
- **Who**: Floor supervisor or admin
- **When**: Before final inspection
- **How**: Use override option, make changes, save

#### Admin Override
- **Who**: Admin users only
- **When**: Emergency situations or corrections
- **How**: Use override option, enter reason, save changes

### Viewing Job Cards

#### Card View Details
- JC number with status badge
- Customer information
- Vehicle details
- Service information
- Estimate and additional costs
- Pending reason (if applicable)
- Action buttons for editing

#### Table View Details
- Compact display of key information
- Horizontal scroll for all columns
- Quick status overview
- Tap row for full details

---

## Web Portal Guide

### Access and Authentication

#### Login Process
1. Open portal URL provided by admin
2. Sign in with your Google account
3. System verifies your role and access
4. Redirected to appropriate portal

#### Portal Assignment
- **EDP Portal**: For billing and invoice management
- **Cashier Portal**: For payment collection and receipts
- Access is based on your assigned role

### EDP Billing Portal

#### Dashboard Features
- **Search**: Find JCs by number or customer name
- **Tabs**: Switch between "Pending Billing" and "Recently Billed"
- **JC Cards**: Display key information and status

#### Billing Process
1. **Select JC**: Click on JC from list or search
2. **Review Information**: Verify customer and vehicle details
3. **Fill Billing Form**:
   - Invoice Number
   - Invoice Date
   - Bill Amount
   - Bill Type (Taxable/Non-Taxable)
   - Tax Amount (if applicable)
   - Total Amount (auto-calculated)
   - Remarks
4. **Submit**: One-time submission - cannot edit after

#### Form Validation
- All required fields must be filled
- Invoice number must be unique
- Bill amounts must be valid numbers
- Tax calculations are automatic

#### Status Tracking
- **Pending**: Ready for billing
- **Billed**: Successfully billed (cannot edit)
- **Recently Billed**: Last 20 billed JCs

### Cashier Portal

#### Dashboard Features
- **Search**: Find JCs by number or customer name
- **Tabs**: "Pending Payment" and "Recently Collected"
- **Payment Status**: Clear visual indicators

#### Payment Collection Process
1. **Select JC**: Choose from pending list
2. **Review Summary**:
   - JC number and customer details
   - Total Due amount
   - Bill and Liability amounts
3. **Enter Payment Details**:
   - Receipt Number (required)
   - Receipt Date (required)
   - Receipt Amount (required)
   - Mode of Payment (Cash, GooglePay, Card, Cheque, NEFT)
   - Gate Pass Date (optional)
   - Remarks (optional)
4. **Calculate Difference**: System shows remaining balance
5. **Confirm**: Submit payment (one-time operation)

#### Payment Modes
- **Cash**: Physical cash payment
- **GooglePay**: UPI payment
- **Card**: Credit/Debit card
- **Cheque**: Bank cheque
- **NEFT**: Bank transfer

#### Difference Calculation
- **Positive**: Balance remaining to be paid
- **Zero**: Fully paid
- **Negative**: Overpayment (warning displayed)

#### Receipt Management
- Receipts generated automatically
- Cannot edit after submission
- View recently collected payments

---

## Role-Specific Instructions

### Service Advisor

#### Daily Responsibilities
1. **Vehicle Intake**: Create JCs for arriving vehicles
2. **Section 1 Completion**: Fill all intake details accurately
3. **DMS Entry**: Complete Section 2 after DMS processing
4. **Status Updates**: Monitor JC progress through dashboard

#### Key Skills
- Customer interaction and data collection
- Accurate vehicle and service information entry
- Toggle option selection (VAS, GST, etc.)
- Estimate calculation and communication

#### Common Tasks
- Register new customers
- Create and update JCs
- Monitor dashboard for assigned JCs
- Communicate with supervisors

#### Access Limitations
- Cannot perform final inspection
- Cannot unlock other advisors' JCs
- Cannot access web portals

### Floor Supervisor

#### Daily Responsibilities
1. **Final Inspection**: Review and approve completed JCs
2. **Section 2 Override**: Unlock and edit when needed
3. **Quality Control**: Ensure service standards met
4. **Team Coordination**: Assign technicians and manage workflow

#### Key Skills
- Vehicle inspection and quality assessment
- Technical knowledge and problem solving
- Team management and coordination
- Decision making for vehicle delivery

#### Common Tasks
- Use SupervisorActivity for final inspections
- Review pending JCs
- Assign technicians to jobs
- Override Section 2 when necessary
- Monitor workshop progress

#### Access Privileges
- Can unlock Section 2 for any JC
- Can perform final inspection
- Cannot access web portals
- Cannot override final inspection (Admin only)

### Admin

#### Daily Responsibilities
1. **User Management**: Approve registrations and manage access
2. **System Oversight**: Monitor all system activities
3. **Emergency Support**: Provide overrides and corrections
4. **Configuration**: Update system settings as needed

#### Key Skills
- System administration and configuration
- User access management
- Troubleshooting and problem resolution
- Data integrity and security management

#### Common Tasks
- Approve device registrations
- Manage user roles and permissions
- Override any section when needed
- Monitor system performance
- Handle user support requests

#### Full Access
- Can override any locked section
- Can edit any JC at any time
- Can access all system features
- Can manage user accounts

### EDP Operator

#### Daily Responsibilities
1. **Billing Management**: Create invoices for completed services
2. **Invoice Generation**: Prepare accurate billing documents
3. **Tax Calculation**: Apply correct tax rates
4. **Record Keeping**: Maintain billing records

#### Key Skills
- Billing and invoice preparation
- Tax calculation and compliance
- Attention to detail and accuracy
- Data entry and validation

#### Common Tasks
- Access EDP Billing Portal
- Process pending billing items
- Generate invoices with correct amounts
- Update billing status

#### Access Limitations
- Can only access EDP Billing Portal
- Cannot edit billing after submission
- Cannot access other portals or app

### Cashier

#### Daily Responsibilities
1. **Payment Collection**: Receive payments from customers
2. **Receipt Generation**: Issue receipts for payments
3. **Cash Management**: Handle cash and electronic payments
4. **Record Updates**: Update payment status in system

#### Key Skills
- Cash handling and payment processing
- Customer service and communication
- Accuracy in financial transactions
- Multiple payment method handling

#### Common Tasks
- Access Cashier Portal
- Process payments for various modes
- Generate receipts and gate passes
- Update payment records

#### Access Limitations
- Can only access Cashier Portal
- Cannot edit payment after submission
- Cannot access other portals or app

---

## Common Workflows

### Standard Job Card Lifecycle

#### 1. Vehicle Arrival
```
Customer arrives → Advisor creates JC → Section 1 completed → JC number generated
```

#### 2. Service Processing
```
DMS entry → Advisor completes Section 2 → Technician assigned → Service performed
```

#### 3. Quality Check
```
Service complete → Supervisor performs final inspection → JC marked as ready
```

#### 4. Billing and Payment
```
Final inspection complete → EDP creates invoice → Cashier receives payment → Vehicle delivered
```

### Emergency Override Workflow

#### When Override is Needed
- Data entry errors discovered
- Customer information changes
- Service modifications required
- System issues preventing normal workflow

#### Override Process
1. **Identify Issue**: Determine what needs correction
2. **Request Override**: Contact authorized user
3. **Perform Override**: Use override option with reason
4. **Document Change**: System logs override details
5. **Verify Fix**: Ensure correction is complete

### Multi-User Collaboration

#### Advisor to Supervisor
- Advisor completes Sections 1 & 2
- Notifies supervisor for final inspection
- Supervisor reviews and approves
- Returns to advisor if corrections needed

#### Supervisor to Admin
- Supervisor identifies system issues
- Requests admin override
- Admin performs override
- Supervisor continues work

#### Cross-Portal Coordination
- EDP creates invoice after final inspection
- Cashier processes payment after billing
- All updates sync to central system

---

## Troubleshooting

### Android App Issues

#### Registration Problems
- **Issue**: "Invalid App Code"
- **Solution**: Verify code with supervisor, check spelling
- **Issue**: "Registration PENDING"
- **Solution**: Wait for admin approval, contact supervisor if delayed

#### Data Sync Issues
- **Issue**: JC not saving
- **Solution**: Check internet connection, try again
- **Issue**: Old data showing
- **Solution**: Pull to refresh dashboard

#### Access Issues
- **Issue**: Cannot edit JC
- **Solution**: Check if section is locked, contact supervisor
- **Issue**: Override not working
- **Solution**: Verify user role, contact admin

### Web Portal Issues

#### Login Problems
- **Issue**: Access denied
- **Solution**: Check if registered in PortalUsers, contact admin
- **Issue**: Wrong portal
- **Solution**: Verify assigned role, use correct portal URL

#### Data Issues
- **Issue**: JC not found in search
- **Solution**: Check spelling, try different search terms
- **Issue**: Form not submitting
- **Solution**: Fill all required fields, check validation messages

#### Submission Errors
- **Issue**: "Already submitted" error
- **Solution**: Item already processed, check recently processed list
- **Issue**: Validation failed
- **Solution**: Review error messages, correct highlighted fields

### General Issues

#### Performance Problems
- **Issue**: Slow loading
- **Solution**: Check internet speed, close other apps
- **Issue**: App crashes
- **Solution**: Restart app, report persistent issues

#### Data Accuracy
- **Issue**: Wrong information displayed
- **Solution**: Refresh data, verify source information
- **Issue**: Missing data
- **Solution**: Check filters, verify data entry

### Getting Help

#### Contact Hierarchy
1. **First Level**: Immediate supervisor
2. **Second Level**: Department head
3. **System Issues**: System administrator
4. **Technical Problems**: IT support

#### Information to Provide
- Your role and user ID
- JC number or specific item
- Error message received
- Steps taken before issue occurred
- Expected vs. actual behavior

---

## Best Practices

### Data Entry
- Double-check all information before submission
- Use proper formats for dates and numbers
- Provide complete customer information
- Add relevant notes and details

### Security
- Protect your login credentials
- Log out when finished
- Report lost devices immediately
- Don't share access codes

### Communication
- Notify supervisors of issues promptly
- Document special circumstances
- Follow established workflows
- Confirm customer details when unsure

### Quality
- Review work before submission
- Use override options judiciously
- Maintain accurate records
- Follow standard procedures

---

## Quick Reference

### Common Keyboard Shortcuts
- **Android**: Use device back button for navigation
- **Web Portal**: Tab key to move between fields

### Important Numbers
- **App Support**: Contact your supervisor
- **System Admin**: [Contact information from your organization]
- **Emergency**: [Emergency contact procedure]

### Status Meanings
- **OPEN**: JC is active and being worked on
- **CLOSED**: JC is completed and delivered
- **PENDING**: Awaiting action or information

---

*This manual should be kept accessible for reference. Last updated: April 2026*
