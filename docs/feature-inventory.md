# Asteron feature inventory

> **Generated file.** Edit [`features.json`](features.json) and run `npm run issues:render`.

Asteron tracks **19** capability areas, **103** deliverable issues and **961** individual features. Each subsection maps to a GitHub issue; each section maps to an epic.

| Area | Milestone | Issues | Features |
| --- | --- | ---: | ---: |
| [1. Complete product architecture](#1-complete-product-architecture) | Core analytics | 1 | 11 |
| [2. Data connectivity and data acquisition](#2-data-connectivity-and-data-acquisition) | Core analytics | 7 | 66 |
| [3. Data preparation, cleansing and transformation](#3-data-preparation-cleansing-and-transformation) | Core analytics | 7 | 79 |
| [4. Interactive visual analytics](#4-interactive-visual-analytics) | Core analytics | 5 | 78 |
| [5. Interactive analytics and exploratory analysis](#5-interactive-analytics-and-exploratory-analysis) | Core analytics | 6 | 46 |
| [6. Statistical analysis and advanced mathematics](#6-statistical-analysis-and-advanced-mathematics) | Advanced analytics | 8 | 89 |
| [7. Predictive analytics and machine learning](#7-predictive-analytics-and-machine-learning) | Advanced analytics | 7 | 83 |
| [8. Geospatial and location intelligence](#8-geospatial-and-location-intelligence) | AI, geospatial and industry | 5 | 44 |
| [9. Industrial analytics and engineering](#9-industrial-analytics-and-engineering) | AI, geospatial and industry | 7 | 64 |
| [10. Real-time analytics and streaming data](#10-real-time-analytics-and-streaming-data) | Platform and operations | 5 | 34 |
| [11. Dashboards, reports and information applications](#11-dashboards-reports-and-information-applications) | Core analytics | 5 | 49 |
| [12. Automation, scripting and extensibility](#12-automation-scripting-and-extensibility) | Platform and operations | 5 | 30 |
| [13. AI-assisted analytics and natural language](#13-ai-assisted-analytics-and-natural-language) | AI, geospatial and industry | 4 | 28 |
| [14. Collaboration, sharing and governance](#14-collaboration-sharing-and-governance) | Platform and operations | 4 | 27 |
| [15. Security, permissions and governance](#15-security-permissions-and-governance) | Platform and operations | 6 | 41 |
| [16. APIs, developer tools and integrations](#16-apis-developer-tools-and-integrations) | Platform and operations | 6 | 46 |
| [17. Enterprise deployment and administration](#17-enterprise-deployment-and-administration) | Platform and operations | 6 | 59 |
| [18. Desktop, web and user interface](#18-desktop-web-and-user-interface) | Core analytics | 4 | 32 |
| [19. Additional and specialized capabilities](#19-additional-and-specialized-capabilities) | Advanced analytics | 5 | 55 |

## 1. Complete product architecture

**Milestone:** Core analytics · **Area:** `platform`

Asteron is delivered as a set of composable capabilities rather than one frozen application. This section tracks the product packages, capability tiers and deployment shapes that define the platform.

### 1.1 Platform components and editions

**Priority:** P0 · **Size:** M · **Features:** 11

- [ ] Visual analytics workspace for data exploration, dashboards and preparation
- [ ] Data science workspace for statistics, machine learning and domain workflows
- [ ] Enterprise layer for administration, sharing, security and deployment
- [ ] Advanced data services for virtualization and distributed access
- [ ] Data streams for real-time and event-driven analytics
- [ ] AI copilot for assisted analytical workflows
- [ ] Mods and extension packages for custom visual components
- [ ] Public APIs and SDKs for integration and application development
- [ ] Advanced statistical modelling and model management
- [ ] Clear core, advanced and edition-dependent capability tiers
- [ ] Documented packaging so deployments expose only licensed capabilities

## 2. Data connectivity and data acquisition

**Milestone:** Core analytics · **Area:** `data`

Asteron must bring heterogeneous data into one analytical environment without forcing a single storage strategy. Connectors are opt-in, credentials stay server-side, and every source records enough metadata to refresh and audit it.

### 2.1 File-based data sources

**Priority:** P0 · **Size:** L · **Features:** 13

- [ ] Microsoft Excel workbooks (XLS and XLSX)
- [ ] CSV files with configurable delimiters and encodings
- [ ] TSV and other delimited text files
- [ ] Plain text and fixed-width files
- [ ] JSON documents and NDJSON record streams
- [ ] XML documents through mapping workflows
- [ ] Spotfire Binary Data Format (SBDF) interchange
- [ ] Spotfire Text Data Format (STDF) interchange
- [ ] SAS datasets
- [ ] Microsoft Access databases
- [ ] ESRI Shapefiles and GeoJSON
- [ ] Clipboard data
- [ ] Custom file-based connectors

### 2.2 Relational database connections

**Priority:** P1 · **Size:** M · **Features:** 12

- [ ] Microsoft SQL Server
- [ ] Oracle Database
- [ ] PostgreSQL
- [ ] MySQL
- [ ] MariaDB
- [ ] IBM Db2
- [ ] SAP HANA
- [ ] Teradata
- [ ] Snowflake
- [ ] Amazon Redshift
- [ ] Generic ODBC-compatible databases
- [ ] Generic JDBC-compatible databases

### 2.3 Cloud and big-data sources

**Priority:** P1 · **Size:** M · **Features:** 8

- [ ] Cloud data warehouses
- [ ] Cloud relational databases
- [ ] Data lakes
- [ ] Distributed data platforms
- [ ] Hadoop environments
- [ ] Apache Spark environments
- [ ] Cloud object storage
- [ ] Enterprise data platforms

### 2.4 Enterprise and application connectivity

**Priority:** P2 · **Size:** M · **Features:** 9

- [ ] Web services
- [ ] REST APIs
- [ ] OData services
- [ ] Enterprise application data
- [ ] ERP systems
- [ ] CRM systems
- [ ] Manufacturing and industrial systems
- [ ] External analytical systems
- [ ] Custom connectors

### 2.5 Data access modes

**Priority:** P1 · **Size:** S · **Features:** 6

- [ ] In-memory data for responsive interactive analysis
- [ ] In-database or external data access
- [ ] Hybrid access combining imported and external data
- [ ] Live and streaming data for monitoring
- [ ] Per-table access mode selection
- [ ] Clear performance and freshness trade-offs in the interface

### 2.6 Data refresh and acquisition management

**Priority:** P1 · **Size:** M · **Features:** 10

- [ ] Reload data from the original source
- [ ] Refresh externally accessed data
- [ ] Scheduled data updates
- [ ] Manage data source connections
- [ ] Configure data access credentials
- [ ] Manage multiple data tables in one analysis
- [ ] Combine multiple data sources
- [ ] Track data loading and transformation history
- [ ] Reuse data connections across analyses
- [ ] Manage data-source dependencies

### 2.7 Data virtualization

**Priority:** P2 · **Size:** M · **Features:** 8

- [ ] Combine distributed data sources
- [ ] Create virtual data views
- [ ] Query multiple underlying systems
- [ ] Avoid unnecessary physical replication
- [ ] Logical data access layer
- [ ] Centralized data access policies
- [ ] Query optimization and caching
- [ ] Present distributed data as one analytical source

## 3. Data preparation, cleansing and transformation

**Milestone:** Core analytics · **Area:** `prep`

Preparation should be visual, inspectable and reproducible. Every transformation carries its parameters and lineage so an analysis can explain how each table was produced.

### 3.1 Data profiling and inspection

**Priority:** P0 · **Size:** M · **Features:** 12

- [ ] Inspect data tables
- [ ] View column names and data types
- [ ] Examine value distributions
- [ ] Identify missing values
- [ ] Examine unique values
- [ ] Identify duplicate records
- [ ] Inspect outliers
- [ ] Inspect minimum and maximum values
- [ ] Understand column relationships
- [ ] Examine metadata
- [ ] Inspect data quality
- [ ] Track changes to the preparation process

### 3.2 Data cleansing

**Priority:** P0 · **Size:** M · **Features:** 12

- [ ] Remove duplicate records
- [ ] Handle missing values
- [ ] Filter invalid records
- [ ] Correct data types
- [ ] Standardize values
- [ ] Replace values
- [ ] Remove unwanted columns
- [ ] Remove unwanted rows
- [ ] Harmonize inconsistent categorical values
- [ ] Clean text fields
- [ ] Transform date and time fields
- [ ] Detect and investigate outliers

### 3.3 Data transformation

**Priority:** P0 · **Size:** L · **Features:** 21

- [ ] Add calculated columns
- [ ] Create calculated measures
- [ ] Rename columns
- [ ] Change column data types
- [ ] Split columns
- [ ] Combine columns
- [ ] Create conditional columns
- [ ] Apply mathematical transformations
- [ ] Apply string transformations
- [ ] Perform date and time transformations
- [ ] Aggregate data
- [ ] Group data
- [ ] Sort data
- [ ] Filter data
- [ ] Pivot data
- [ ] Unpivot data
- [ ] Reshape tables
- [ ] Merge datasets
- [ ] Join datasets
- [ ] Append datasets
- [ ] Create derived tables

### 3.4 Data joining and relationships

**Priority:** P1 · **Size:** M · **Features:** 9

- [ ] Inner joins
- [ ] Left joins
- [ ] Right joins
- [ ] Full outer joins
- [ ] Match datasets through common keys
- [ ] Relate multiple data tables
- [ ] Handle different levels of granularity
- [ ] Combine transactional and reference data
- [ ] Work with hierarchical relationships

### 3.5 Visual preparation workflow

**Priority:** P1 · **Size:** M · **Features:** 8

- [ ] Visual representation of data tables
- [ ] Inspect transformation steps
- [ ] Inspect data source connections
- [ ] Inspect data relationships
- [ ] Inspect data flow
- [ ] Reorder or modify preparation steps
- [ ] Preview the effect of transformations
- [ ] Persist the preparation graph in the analysis

### 3.6 Data aggregation

**Priority:** P0 · **Size:** M · **Features:** 12

- [ ] Sum
- [ ] Average
- [ ] Minimum
- [ ] Maximum
- [ ] Count
- [ ] Distinct count
- [ ] Median
- [ ] Standard deviation
- [ ] Variance
- [ ] Other supported aggregation functions
- [ ] Group-level calculations
- [ ] Window and over-expression calculations

### 3.7 Data lineage and history

**Priority:** P1 · **Size:** S · **Features:** 5

- [ ] Trace the original data source
- [ ] Inspect transformation history
- [ ] Understand how a table was produced
- [ ] Identify how data was modified
- [ ] Reproduce preparation steps through the analysis

## 4. Interactive visual analytics

**Milestone:** Core analytics · **Area:** `viz`

Visualization is the primary analysis surface. Asteron combines built-in chart types with a registry that supports extensions, shared interaction semantics and exportable visual specifications.

### 4.1 Core visualization types

**Priority:** P0 · **Size:** M · **Features:** 10

- [ ] Bar and column charts
- [ ] Line charts
- [ ] Scatter plots
- [ ] Map charts
- [ ] KPI charts
- [ ] Waterfall charts
- [ ] Pareto charts with cumulative contribution
- [ ] Beeswarm plots
- [ ] Gantt charts
- [ ] Donut charts

### 4.2 Additional visualization and analytical displays

**Priority:** P1 · **Size:** L · **Features:** 15

- [ ] Pie charts
- [ ] Combination charts
- [ ] Cross tables
- [ ] Summary tables
- [ ] Details-on-demand tables
- [ ] Graphical tables
- [ ] Box plots
- [ ] Treemaps
- [ ] Heat maps
- [ ] Parallel coordinate plots
- [ ] 3D scatter plots
- [ ] 3D spatial visualizations
- [ ] Histogram-style distributions
- [ ] Text areas with interactive controls
- [ ] Streaming visualizations

### 4.3 Visualization customization

**Priority:** P0 · **Size:** L · **Features:** 27

- [ ] Configure X and Y axes
- [ ] Configure secondary axes
- [ ] Configure logarithmic scales
- [ ] Configure linear scales
- [ ] Customize axis ranges
- [ ] Customize axis labels
- [ ] Customize legends
- [ ] Configure color schemes
- [ ] Categorical and continuous color scales
- [ ] Customize marker shapes
- [ ] Customize marker sizes
- [ ] Change line styles
- [ ] Customize fonts
- [ ] Customize backgrounds
- [ ] Configure grid lines
- [ ] Configure reference lines
- [ ] Configure reference markers
- [ ] Configure reference bands
- [ ] Add annotations
- [ ] Configure tooltips
- [ ] Control data labels
- [ ] Customize titles and descriptions
- [ ] Configure trellising
- [ ] Configure small multiples
- [ ] Apply visualization themes
- [ ] Control visual ordering
- [ ] Apply conditional formatting

### 4.4 Advanced visualization interaction

**Priority:** P0 · **Size:** L · **Features:** 16

- [ ] Zoom in and out
- [ ] Pan across visualizations
- [ ] Select individual data points
- [ ] Select multiple data points
- [ ] Mark data points
- [ ] Highlight selected records
- [ ] Cross-filter multiple visualizations
- [ ] Drill down into categories
- [ ] Drill through to detailed information
- [ ] Change displayed dimensions
- [ ] Change measures dynamically
- [ ] Compare data subsets
- [ ] Synchronize selections
- [ ] Selection-based calculations
- [ ] Interact with visualizations through dashboards
- [ ] Display details-on-demand

### 4.5 Custom visualization framework

**Priority:** P1 · **Size:** M · **Features:** 10

- [ ] Build custom charts
- [ ] Create interactive components
- [ ] Integrate JavaScript chart libraries
- [ ] Package reusable visualizations
- [ ] Develop custom user interactions
- [ ] Add specialized analytical visualizations
- [ ] Extend the existing workspace interface
- [ ] Distribute reusable extensions
- [ ] Support D3.js and Highcharts-based components
- [ ] Maintain compatibility with older extension mechanisms

## 5. Interactive analytics and exploratory analysis

**Milestone:** Core analytics · **Area:** `interaction`

Analysis is a conversation with data: filter, mark, compare, drill and test scenarios without rebuilding the dashboard. Interactions must stay consistent across every visual and every client.

### 5.1 Filtering

**Priority:** P0 · **Size:** M · **Features:** 12

- [ ] Filter by numerical values
- [ ] Filter by categories
- [ ] Filter by dates
- [ ] Filter by ranges
- [ ] Filter by hierarchical categories
- [ ] Filter by expressions
- [ ] Filter using lists
- [ ] Apply multiple filters simultaneously
- [ ] Combine filter conditions
- [ ] Apply filtering across multiple visualizations
- [ ] Configure filtering schemes
- [ ] Save and reuse filter configurations

### 5.2 Marking and selection

**Priority:** P0 · **Size:** M · **Features:** 8

- [ ] Select individual records
- [ ] Select groups of records
- [ ] Mark data points in visualizations
- [ ] Highlight matching observations
- [ ] Compare selected and unselected records
- [ ] Use selections as inputs to other visualizations
- [ ] Apply calculations to marked data
- [ ] Use marking to explore relationships

### 5.3 Drill-down and drill-through

**Priority:** P1 · **Size:** S · **Features:** 7

- [ ] Drill into hierarchical data
- [ ] Explore detailed records
- [ ] Navigate between analytical levels
- [ ] Use hierarchical dimensions
- [ ] Drill from summary charts into tables
- [ ] Create guided navigation workflows
- [ ] Configure actions based on selected records

### 5.4 Trellising and multidimensional analysis

**Priority:** P0 · **Size:** S · **Features:** 6

- [ ] Split visualizations by category
- [ ] Compare multiple segments
- [ ] Compare products, departments or locations side by side
- [ ] Create multiple panels from one visualization
- [ ] Perform multivariate comparisons
- [ ] Investigate relationships between variables

### 5.5 What-if analysis

**Priority:** P1 · **Size:** S · **Features:** 7

- [ ] Modify input parameters
- [ ] Change thresholds
- [ ] Compare scenarios
- [ ] Use calculated expressions
- [ ] Evaluate the effect of changing variables
- [ ] Integrate simulation or predictive models
- [ ] Present scenario results interactively

### 5.6 AI-assisted exploration recommendations

**Priority:** P2 · **Size:** S · **Features:** 6

- [ ] Recommend suitable visualizations
- [ ] Suggest ways to explore data
- [ ] Assist in identifying patterns
- [ ] Discover potential relationships
- [ ] Surface interesting data characteristics
- [ ] Guide users toward additional analytical exploration

## 6. Statistical analysis and advanced mathematics

**Milestone:** Advanced analytics · **Area:** `stats`

Statistical work must be reproducible and explainable. Asteron exposes descriptive statistics, inference, modelling and quality engineering with formulas, assumptions and exportable results.

### 6.1 Descriptive statistics

**Priority:** P1 · **Size:** L · **Features:** 18

- [ ] Mean
- [ ] Median
- [ ] Mode through supported statistical workflows
- [ ] Minimum
- [ ] Maximum
- [ ] Range
- [ ] Variance
- [ ] Standard deviation
- [ ] Standard error
- [ ] Quartiles
- [ ] Percentiles
- [ ] Interquartile range
- [ ] Skewness
- [ ] Kurtosis
- [ ] Frequency distributions
- [ ] Cumulative distributions
- [ ] Distribution summaries
- [ ] Correlation coefficients

### 6.2 Inferential statistics

**Priority:** P1 · **Size:** M · **Features:** 9

- [ ] Hypothesis testing
- [ ] Null and alternative hypothesis testing
- [ ] Confidence intervals
- [ ] Significance testing
- [ ] P-value analysis
- [ ] Parametric tests
- [ ] Non-parametric tests
- [ ] Sampling analysis
- [ ] Statistical comparisons between populations

### 6.3 Statistical tests

**Priority:** P1 · **Size:** L · **Features:** 15

- [ ] Independent samples t-test
- [ ] Paired samples t-test
- [ ] One-sample t-test
- [ ] One-way ANOVA
- [ ] Two-way ANOVA
- [ ] Multivariate ANOVA (MANOVA)
- [ ] Chi-square tests
- [ ] Goodness-of-fit tests
- [ ] Tests of independence
- [ ] Mann-Whitney U test
- [ ] Wilcoxon signed-rank test
- [ ] Kruskal-Wallis test
- [ ] Friedman test
- [ ] Normality tests
- [ ] Variance homogeneity tests

### 6.4 Regression analysis

**Priority:** P1 · **Size:** M · **Features:** 12

- [ ] Simple linear regression
- [ ] Multiple linear regression
- [ ] Polynomial regression
- [ ] Nonlinear regression
- [ ] Logistic regression
- [ ] Regression diagnostics
- [ ] Residual analysis
- [ ] Goodness-of-fit measurements
- [ ] Coefficient estimation
- [ ] Regression line fitting
- [ ] Curve fitting
- [ ] Prediction using regression models

### 6.5 Correlation and relationship analysis

**Priority:** P1 · **Size:** M · **Features:** 8

- [ ] Pearson correlation
- [ ] Spearman rank correlation
- [ ] Correlation matrices
- [ ] Pairwise variable analysis
- [ ] Relationship discovery
- [ ] Multivariate correlation
- [ ] Similarity analysis
- [ ] Dependency analysis

### 6.6 Multivariate analysis

**Priority:** P2 · **Size:** M · **Features:** 8

- [ ] Principal Component Analysis (PCA)
- [ ] Factor analysis
- [ ] Cluster analysis
- [ ] Discriminant analysis
- [ ] Multivariate regression
- [ ] Dimensionality reduction
- [ ] Multivariate visualization
- [ ] Variable relationship analysis

### 6.7 Statistical process control

**Priority:** P1 · **Size:** M · **Features:** 9

- [ ] Control charts
- [ ] Statistical process monitoring
- [ ] Process variation analysis
- [ ] Process capability analysis
- [ ] Defect analysis
- [ ] Quality measurements
- [ ] Process stability analysis
- [ ] Statistical monitoring of production variables
- [ ] Identification of unusual process behaviour

### 6.8 Distribution and probability analysis

**Priority:** P2 · **Size:** M · **Features:** 10

- [ ] Probability distributions
- [ ] Normal distribution analysis
- [ ] Binomial distribution
- [ ] Poisson distribution
- [ ] Exponential distribution
- [ ] Weibull distribution
- [ ] Distribution fitting
- [ ] Probability plots
- [ ] Density estimation
- [ ] Distribution comparisons

## 7. Predictive analytics and machine learning

**Milestone:** Advanced analytics · **Area:** `ml`

The data science layer extends Asteron beyond descriptive analytics with supervised and unsupervised learning, model evaluation and operational scoring. Reproducibility and data governance are first-class requirements.

### 7.1 Supervised machine learning

**Priority:** P1 · **Size:** L · **Features:** 14

- [ ] Linear regression
- [ ] Logistic regression
- [ ] Decision trees
- [ ] Classification algorithms
- [ ] Regression algorithms
- [ ] Random forest models
- [ ] Gradient boosting
- [ ] Support vector machines
- [ ] Neural network modelling
- [ ] Model training
- [ ] Model evaluation
- [ ] Model comparison
- [ ] Model prediction
- [ ] Feature selection

### 7.2 Unsupervised machine learning

**Priority:** P1 · **Size:** M · **Features:** 10

- [ ] K-means clustering
- [ ] Hierarchical clustering
- [ ] Density-based clustering
- [ ] Cluster visualization
- [ ] Cluster comparison
- [ ] Anomaly detection
- [ ] Outlier identification
- [ ] Pattern discovery
- [ ] Similarity analysis
- [ ] Dimensionality reduction

### 7.3 Predictive modelling

**Priority:** P1 · **Size:** M · **Features:** 10

- [ ] Predict future outcomes
- [ ] Predict equipment failure
- [ ] Predict demand
- [ ] Predict product quality
- [ ] Predict operational performance
- [ ] Predict customer behaviour
- [ ] Predict production defects
- [ ] Estimate future measurements
- [ ] Compare actual versus predicted values
- [ ] Analyse model errors

### 7.4 Model development and evaluation

**Priority:** P1 · **Size:** L · **Features:** 15

- [ ] Prepare data for modelling
- [ ] Feature engineering
- [ ] Feature selection
- [ ] Training and test datasets
- [ ] Model training
- [ ] Model validation
- [ ] Cross-validation
- [ ] Prediction accuracy evaluation
- [ ] Confusion matrices
- [ ] Classification performance
- [ ] Regression performance
- [ ] Model comparison
- [ ] Model deployment through supported services
- [ ] Model scoring
- [ ] Reusable analytical workflows

### 7.5 Time-series analytics

**Priority:** P1 · **Size:** M · **Features:** 12

- [ ] Time-series exploration
- [ ] Trend analysis
- [ ] Seasonality analysis
- [ ] Forecasting
- [ ] Historical pattern analysis
- [ ] Time-based comparisons
- [ ] Moving averages
- [ ] Trend estimation
- [ ] Anomaly detection
- [ ] Predictive time-series modelling
- [ ] Forecast comparison
- [ ] Monitoring time-dependent measurements

### 7.6 AI and statistical programming integrations

**Priority:** P1 · **Size:** M · **Features:** 8

- [ ] Python integration
- [ ] R integration
- [ ] TIBCO Enterprise Runtime for R (TERR) compatibility
- [ ] Statistical scripts
- [ ] Custom analytical functions
- [ ] External machine learning libraries
- [ ] Reusable data functions
- [ ] Model execution through analytical services

### 7.7 Advanced statistical modelling and model operations

**Priority:** P2 · **Size:** L · **Features:** 14

- [ ] Comprehensive statistical analysis
- [ ] Automated data preparation
- [ ] Advanced statistical modelling
- [ ] Predictive modelling
- [ ] Neural network modelling
- [ ] Data mining
- [ ] Machine learning workflows
- [ ] Rules builder
- [ ] Metadata management
- [ ] Analytical job scheduling
- [ ] Model management
- [ ] Versioning and approval workflows
- [ ] Monitoring and alerting
- [ ] Live scoring through additional services

## 8. Geospatial and location intelligence

**Milestone:** AI, geospatial and industry · **Area:** `geo`

Location is a first-class analytical dimension. Asteron should render spatial data without requiring an external tile server, while supporting standard formats, layers and industrial spatial workflows.

### 8.1 Geographic visualization

**Priority:** P1 · **Size:** M · **Features:** 10

- [ ] Geographic maps
- [ ] Point maps
- [ ] Marker maps
- [ ] Location-based visualizations
- [ ] Geographic heat maps
- [ ] Geographic data distributions
- [ ] Geographic comparisons
- [ ] Latitude and longitude plotting
- [ ] Coordinate-based visualization
- [ ] Geographic aggregations

### 8.2 Geographic data formats

**Priority:** P1 · **Size:** S · **Features:** 7

- [ ] ESRI Shapefiles
- [ ] GeoJSON
- [ ] Geographic coordinates
- [ ] Spatial reference data
- [ ] Map images
- [ ] Web Map Service (WMS) layers
- [ ] Supported map services

### 8.3 Map layers

**Priority:** P1 · **Size:** M · **Features:** 9

- [ ] Marker layers
- [ ] Feature layers
- [ ] Map reference layers
- [ ] Image layers
- [ ] WMS layers
- [ ] Multiple data layers
- [ ] Layer-based geographic visualization
- [ ] Layer visibility control
- [ ] Layer customization

### 8.4 Spatial analytics

**Priority:** P2 · **Size:** M · **Features:** 10

- [ ] Location-based filtering
- [ ] Geographic grouping
- [ ] Spatial distribution analysis
- [ ] Spatial comparisons
- [ ] Geographic clustering
- [ ] Point-based analysis
- [ ] Spatial pattern detection
- [ ] Geographical drill-down
- [ ] Multilayer spatial analysis
- [ ] Specialized spatial analysis in industry packages

### 8.5 Industrial spatial analytics

**Priority:** P2 · **Size:** M · **Features:** 8

- [ ] Oil and gas well locations
- [ ] Reservoir mapping
- [ ] Drilling locations
- [ ] Pipeline networks
- [ ] Manufacturing facility locations
- [ ] Distribution centre locations
- [ ] Supply chain geography
- [ ] Geographical asset monitoring

## 9. Industrial analytics and engineering

**Milestone:** AI, geospatial and industry · **Area:** `industry`

Process industries need analytics that understand machines, batches, wells and time. These capabilities package statistical quality control and predictive maintenance into repeatable domain workflows.

### 9.1 Manufacturing analytics

**Priority:** P1 · **Size:** M · **Features:** 12

- [ ] Production performance analysis
- [ ] Production yield analysis
- [ ] Manufacturing process monitoring
- [ ] Quality analysis
- [ ] Defect identification
- [ ] Production efficiency analysis
- [ ] Machine performance monitoring
- [ ] Equipment performance analysis
- [ ] Process optimization
- [ ] Root-cause investigation
- [ ] Production variability analysis
- [ ] Manufacturing KPI monitoring

### 9.2 Predictive maintenance

**Priority:** P1 · **Size:** M · **Features:** 8

- [ ] Equipment health monitoring
- [ ] Equipment failure prediction
- [ ] Condition monitoring
- [ ] Machine degradation analysis
- [ ] Maintenance trend analysis
- [ ] Abnormal equipment behaviour detection
- [ ] Predictive failure modelling
- [ ] Maintenance prioritization through analytical workflows

### 9.3 Reliability engineering

**Priority:** P1 · **Size:** M · **Features:** 10

- [ ] Reliability analysis
- [ ] Failure-rate analysis
- [ ] Failure distribution modelling
- [ ] Weibull analysis
- [ ] Time-to-failure analysis
- [ ] Survival analysis through supported statistical functionality
- [ ] Equipment lifetime analysis
- [ ] Reliability prediction
- [ ] Failure pattern identification
- [ ] Risk-based maintenance analysis

### 9.4 Process engineering

**Priority:** P1 · **Size:** M · **Features:** 11

- [ ] Process parameter analysis
- [ ] Process optimization
- [ ] Process stability monitoring
- [ ] Process capability analysis
- [ ] Statistical process control
- [ ] Production parameter comparisons
- [ ] Temperature analysis
- [ ] Pressure analysis
- [ ] Flow-rate analysis
- [ ] Machine operating-condition analysis
- [ ] Process deviation detection

### 9.5 Energy analytics

**Priority:** P1 · **Size:** M · **Features:** 10

- [ ] Oil and gas data analysis
- [ ] Well performance analytics
- [ ] Reservoir data visualization
- [ ] Drilling data analysis
- [ ] Production optimization
- [ ] Energy consumption monitoring
- [ ] Equipment performance
- [ ] Time-series analysis
- [ ] Industrial sensor analysis
- [ ] Spatial well analysis

### 9.6 Missing-data and operational analytics

**Priority:** P2 · **Size:** S · **Features:** 7

- [ ] Missing-data identification
- [ ] Missing-data analysis
- [ ] Missing-data handling through supported workflows
- [ ] Irregular time-series analysis
- [ ] Operational anomaly detection
- [ ] Equipment condition analysis
- [ ] Data quality monitoring

### 9.7 Industrial data visualization

**Priority:** P2 · **Size:** S · **Features:** 6

- [ ] Specialized time-series visualizations
- [ ] Industrial process visualizations
- [ ] Well and reservoir visualizations
- [ ] 3D well-spacing analysis
- [ ] Spatial engineering visualization
- [ ] Manufacturing-specific visual analytics

## 10. Real-time analytics and streaming data

**Milestone:** Platform and operations · **Area:** `streaming`

Streaming analytics turns dashboards into operational instruments. Asteron should support event ingestion, live visuals and threshold detection with clear freshness and backpressure semantics.

### 10.1 Real-time data ingestion

**Priority:** P2 · **Size:** S · **Features:** 6

- [ ] Ingest streaming data
- [ ] Connect to live data sources
- [ ] Process continuously arriving events
- [ ] Incorporate industrial sensor data
- [ ] Analyse operational event streams
- [ ] Process time-dependent data

### 10.2 Real-time visualization

**Priority:** P2 · **Size:** S · **Features:** 7

- [ ] Live charts
- [ ] Streaming line charts
- [ ] Live KPI monitoring
- [ ] Real-time trend visualization
- [ ] Time-based monitoring
- [ ] Streaming dashboards
- [ ] Live operational dashboards

### 10.3 Real-time analytics

**Priority:** P2 · **Size:** M · **Features:** 8

- [ ] Monitor incoming measurements
- [ ] Identify changing conditions
- [ ] Detect abnormal behaviour
- [ ] Monitor operational thresholds
- [ ] Identify potential anomalies
- [ ] Analyse event patterns
- [ ] Apply analytical algorithms to streaming data
- [ ] Support automated decision workflows through integrated systems

### 10.4 Industrial stream use cases

**Priority:** P2 · **Size:** M · **Features:** 9

- [ ] Monitor manufacturing machinery
- [ ] Track production line performance
- [ ] Monitor industrial sensors
- [ ] Detect abnormal temperatures
- [ ] Monitor pressure changes
- [ ] Monitor supply chains
- [ ] Track inventory movements
- [ ] Monitor financial market movements
- [ ] Identify operational problems as they happen

### 10.5 Real-time operational integration

**Priority:** P2 · **Size:** S · **Features:** 4

- [ ] Connect streaming analytics with applications
- [ ] Integrate event-driven workflows
- [ ] Connect analytics with operational systems
- [ ] Use real-time analytical outputs in downstream processes

## 11. Dashboards, reports and information applications

**Milestone:** Core analytics · **Area:** `dashboard`

Dashboards are products, not screenshots. Asteron supports multi-page analytical applications with authored narrative, reusable components and reporting outputs that preserve interaction.

### 11.1 Dashboard creation

**Priority:** P0 · **Size:** M · **Features:** 10

- [ ] Create multiple dashboard pages
- [ ] Place multiple visualizations on a page
- [ ] Create interactive layouts
- [ ] Build analytical dashboards
- [ ] Build operational dashboards
- [ ] Build KPI dashboards
- [ ] Create department-specific dashboards
- [ ] Create executive dashboards
- [ ] Create multi-page analytical applications
- [ ] Design guided analytical experiences

### 11.2 Dashboard components

**Priority:** P0 · **Size:** M · **Features:** 12

- [ ] Charts
- [ ] Tables
- [ ] KPI displays
- [ ] Text areas
- [ ] Images
- [ ] Hyperlinks
- [ ] Buttons
- [ ] Interactive controls
- [ ] Filter panels
- [ ] Navigation elements
- [ ] Embedded visualizations
- [ ] Custom Mods

### 11.3 Dashboard interactivity

**Priority:** P0 · **Size:** M · **Features:** 10

- [ ] Global filtering
- [ ] Cross-filtering
- [ ] Interactive selections
- [ ] Drill-down
- [ ] Drill-through
- [ ] Dynamic visualization updates
- [ ] Parameter-based interaction
- [ ] User-driven analytical navigation
- [ ] Context-sensitive content
- [ ] Action buttons

### 11.4 Reporting and exports

**Priority:** P1 · **Size:** M · **Features:** 9

- [ ] Export analysis to PDF
- [ ] Export visualizations
- [ ] Export data to supported formats
- [ ] Export to Excel
- [ ] Export images
- [ ] Export selected visualization content
- [ ] Generate reports through automation workflows
- [ ] Distribute analytical outputs
- [ ] Export visualizations into Microsoft PowerPoint templates

### 11.5 Guided analytical applications

**Priority:** P1 · **Size:** M · **Features:** 8

- [ ] Create step-by-step analytical experiences
- [ ] Add explanations to dashboards
- [ ] Create control panels
- [ ] Add interactive buttons
- [ ] Provide navigation between analysis pages
- [ ] Create user-friendly interfaces for non-technical users
- [ ] Build reusable analytical applications
- [ ] Embed analytical components into other applications

## 12. Automation, scripting and extensibility

**Milestone:** Platform and operations · **Area:** `automation`

Automation should make analyses repeatable without hiding what changed. Asteron connects scheduled refreshes, report generation, data functions and event-driven actions to the same governed analysis model.

### 12.1 Data automation

**Priority:** P1 · **Size:** S · **Features:** 6

- [ ] Schedule data refreshes
- [ ] Automate analysis updates
- [ ] Refresh data on a schedule
- [ ] Execute data preparation workflows
- [ ] Automate analytical processing
- [ ] Run scheduled analytical jobs

### 12.2 Report automation

**Priority:** P1 · **Size:** S · **Features:** 6

- [ ] Generate reports automatically
- [ ] Export analysis results
- [ ] Distribute analytical reports
- [ ] Execute automated reporting tasks
- [ ] Schedule report generation
- [ ] Send outputs to downstream destinations through supported integrations

### 12.3 Analytical automation

**Priority:** P1 · **Size:** S · **Features:** 7

- [ ] Execute data functions
- [ ] Run Python scripts
- [ ] Run R scripts
- [ ] Execute TERR scripts
- [ ] Trigger analytical calculations
- [ ] Run automated model workflows
- [ ] Execute reusable analysis procedures

### 12.4 Event-driven automation

**Priority:** P2 · **Size:** S · **Features:** 4

- [ ] Trigger workflows through integrated systems
- [ ] Connect analytical results to external applications
- [ ] Integrate with event-processing systems
- [ ] Support automated operational actions through APIs and connected services

### 12.5 Automation service compatibility

**Priority:** P2 · **Size:** S · **Features:** 7

- [ ] Open analyses as automated tasks
- [ ] Refresh data during automation
- [ ] Save analyses during automation
- [ ] Export reports during automation
- [ ] Execute configured task sequences
- [ ] Run scheduled operations
- [ ] Modernized service architecture with migration guidance

## 13. AI-assisted analytics and natural language

**Milestone:** AI, geospatial and industry · **Area:** `ai`

Asteron treats assistance as a spectrum: deterministic recommendations, natural-language copilots, external model integration and industrial AI. Each tier has different privacy, latency and trust requirements.

### 13.1 AI-assisted recommendations

**Priority:** P2 · **Size:** S · **Features:** 6

- [ ] Suggest suitable visualizations
- [ ] Recommend ways to explore data
- [ ] Identify potential relationships
- [ ] Surface interesting patterns
- [ ] Help discover unusual data characteristics
- [ ] Suggest analytical directions

### 13.2 Natural-language analytical copilot

**Priority:** P2 · **Size:** S · **Features:** 7

- [ ] Ask questions about analytical data using natural language
- [ ] Assist with data exploration
- [ ] Guide users through analytical tasks
- [ ] Help generate insights
- [ ] Assist with analytical workflows
- [ ] Accelerate common tasks
- [ ] Interact with data without manually constructing every operation

### 13.3 AI and machine learning integration

**Priority:** P2 · **Size:** M · **Features:** 8

- [ ] Integrate external AI models
- [ ] Execute Python-based AI workflows
- [ ] Execute R-based analytical workflows
- [ ] Integrate machine learning algorithms
- [ ] Use predictive models in analytical applications
- [ ] Visualize model results
- [ ] Analyse model predictions
- [ ] Integrate external analytical services

### 13.4 AI in industrial analytics

**Priority:** P2 · **Size:** S · **Features:** 7

- [ ] Predict operational failures
- [ ] Identify unusual patterns
- [ ] Detect changes in process behaviour
- [ ] Analyse equipment conditions
- [ ] Support predictive maintenance
- [ ] Identify potential quality issues
- [ ] Assist operational decision-making

## 14. Collaboration, sharing and governance

**Milestone:** Platform and operations · **Area:** `collab`

Collaboration requires a shared source of truth. Asteron Library provides centralized, permissioned analytical content that teams can reuse, review and embed without losing provenance.

### 14.1 Analysis sharing

**Priority:** P1 · **Size:** M · **Features:** 8

- [ ] Save analyses
- [ ] Publish analyses to the Library
- [ ] Share dashboards
- [ ] Share analytical applications
- [ ] Share reusable analysis templates
- [ ] Share visualization configurations
- [ ] Distribute analyses to other users
- [ ] Control access to published content

### 14.2 Collaborative analytics

**Priority:** P1 · **Size:** S · **Features:** 7

- [ ] Share findings
- [ ] Provide analytical context through text areas
- [ ] Distribute common dashboards
- [ ] Reuse analytical applications
- [ ] Maintain shared analytical resources
- [ ] Enable different departments to work with common datasets
- [ ] Share governed analytical applications

### 14.3 Enterprise content management

**Priority:** P1 · **Size:** S · **Features:** 7

- [ ] Centralized analytical Library
- [ ] Folder organization
- [ ] Content permissions
- [ ] Access-controlled content
- [ ] Reusable data connections
- [ ] Shared analytical assets
- [ ] Centralized management of published analyses

### 14.4 Embedding and distribution

**Priority:** P2 · **Size:** S · **Features:** 5

- [ ] Embed visualizations in websites
- [ ] Embed analytical applications in external applications
- [ ] Integrate dashboards into portals
- [ ] Share analytics through browser-based clients
- [ ] Distribute analytics to mobile and desktop users through supported clients

## 15. Security, permissions and governance

**Milestone:** Platform and operations · **Area:** `security`

Enterprise analytics is only useful if access is trustworthy. Asteron separates identity, authorization, data policy and audit so that sharing an insight never silently widens access to its source data.

### 15.1 User management

**Priority:** P1 · **Size:** S · **Features:** 7

- [ ] Create users
- [ ] Manage user accounts
- [ ] Manage user groups
- [ ] Assign licenses
- [ ] Manage user preferences
- [ ] Control access to analytical applications
- [ ] Manage user permissions

### 15.2 Authentication

**Priority:** P1 · **Size:** S · **Features:** 6

- [ ] Enterprise authentication
- [ ] LDAP integration
- [ ] Active Directory integration
- [ ] OpenID Connect (OIDC)
- [ ] OAuth 2.0
- [ ] Single Sign-On (SSO) through supported identity configurations

### 15.3 Authorization and access control

**Priority:** P1 · **Size:** M · **Features:** 8

- [ ] Role-based access control
- [ ] Group-based access
- [ ] Library permissions
- [ ] Content-level access control
- [ ] Data access permissions
- [ ] Administrative permissions
- [ ] User-specific capabilities
- [ ] License-based feature access

### 15.4 Data governance

**Priority:** P1 · **Size:** S · **Features:** 7

- [ ] Govern access to data
- [ ] Centralize analytical content
- [ ] Manage data-source connections
- [ ] Control access to distributed data
- [ ] Apply enterprise data policies
- [ ] Maintain data-access boundaries
- [ ] Manage reusable analytical assets

### 15.5 Auditing and compliance

**Priority:** P2 · **Size:** S · **Features:** 7

- [ ] Audit trails
- [ ] Administrative monitoring
- [ ] Security-related logging
- [ ] User and permission management history
- [ ] Compliance-oriented deployment
- [ ] Support for regulated analytical workflows
- [ ] Configurable governance mechanisms

### 15.6 Security infrastructure

**Priority:** P1 · **Size:** S · **Features:** 6

- [ ] Encrypted communication
- [ ] Secure enterprise authentication
- [ ] Controlled application access
- [ ] Managed credentials and connections
- [ ] Server-side access control
- [ ] Enterprise deployment security

## 16. APIs, developer tools and integrations

**Milestone:** Platform and operations · **Area:** `api`

Asteron is a platform, not a sealed application. Stable APIs, a typed SDK and a documented Mods contract let teams automate analyses, embed components and build domain applications.

### 16.1 Platform APIs

**Priority:** P1 · **Size:** M · **Features:** 8

- [ ] REST APIs
- [ ] Low-level language APIs
- [ ] Administrative APIs
- [ ] Library management APIs
- [ ] Analysis-related APIs
- [ ] Automation interfaces
- [ ] Integration with external applications
- [ ] Programmatic interaction with analytical services

### 16.2 Extension SDK

**Priority:** P2 · **Size:** S · **Features:** 7

- [ ] Develop extensions
- [ ] Create custom functionality
- [ ] Extend existing analytical components
- [ ] Integrate external systems
- [ ] Develop specialized analytical applications
- [ ] Create custom interactions
- [ ] Build reusable software components

### 16.3 Mods SDK

**Priority:** P1 · **Size:** M · **Features:** 8

- [ ] Build custom visualizations
- [ ] Build custom analytical components
- [ ] Create reusable Mods
- [ ] Use JavaScript
- [ ] Integrate D3.js
- [ ] Integrate Highcharts
- [ ] Build interactive visualization experiences
- [ ] Distribute extensions

### 16.4 Scripting and expressions

**Priority:** P1 · **Size:** M · **Features:** 8

- [ ] Python scripts
- [ ] R scripts
- [ ] TERR scripts
- [ ] IronPython scripting in supported environments
- [ ] JavaScript integration in supported text-area and extension workflows
- [ ] Custom expressions
- [ ] Automated calculations
- [ ] Data functions

### 16.5 Data functions

**Priority:** P1 · **Size:** M · **Features:** 8

- [ ] Run statistical calculations
- [ ] Execute machine learning models
- [ ] Perform complex mathematical calculations
- [ ] Process external data
- [ ] Generate predicted values
- [ ] Create calculated output tables
- [ ] Reuse analytical functions
- [ ] Connect Python and R workflows to visualizations

### 16.6 Embedded analytics

**Priority:** P2 · **Size:** S · **Features:** 7

- [ ] Embed visualizations in web applications
- [ ] Embed dashboards in portals
- [ ] Integrate with custom applications
- [ ] Use JavaScript APIs
- [ ] Create custom analytical interfaces
- [ ] Connect external applications with Asteron
- [ ] Create domain-specific analytical applications

## 17. Enterprise deployment and administration

**Milestone:** Platform and operations · **Area:** `deploy`

Asteron Enterprise is designed for centralized operation: identity, policy, services and content are configured once and observed continuously. Every deployment mode should share the same security and upgrade model.

### 17.1 Deployment options

**Priority:** P1 · **Size:** M · **Features:** 8

- [ ] On-premises deployment
- [ ] Cloud deployment
- [ ] Private cloud deployment
- [ ] Enterprise data-centre deployment
- [ ] Deployment on supported Linux environments
- [ ] Deployment on supported Windows environments
- [ ] Containerized deployments
- [ ] Kubernetes deployments

### 17.2 Infrastructure architecture

**Priority:** P1 · **Size:** M · **Features:** 11

- [ ] Application server
- [ ] Metadata database
- [ ] Web player and web-client services
- [ ] Automation services
- [ ] Python analytical services
- [ ] R analytical services
- [ ] TERR analytical services
- [ ] Identity management integration
- [ ] Load balancing
- [ ] Logging infrastructure
- [ ] Metrics infrastructure

### 17.3 Scalability

**Priority:** P2 · **Size:** M · **Features:** 9

- [ ] Multiple server instances
- [ ] Load balancing
- [ ] Resource pools
- [ ] Routing rules
- [ ] Service grouping
- [ ] Distributed deployment
- [ ] Auto-scaling in supported deployments
- [ ] Management of concurrent users
- [ ] Centralized administration

### 17.4 System administration

**Priority:** P2 · **Size:** M · **Features:** 11

- [ ] Manage server configurations
- [ ] Manage user accounts
- [ ] Manage groups
- [ ] Manage licenses
- [ ] Manage system preferences
- [ ] Monitor server services
- [ ] Manage resource allocation
- [ ] Configure service routing
- [ ] Manage scheduled tasks
- [ ] Monitor system performance
- [ ] Manage deployment environments

### 17.5 Monitoring and observability

**Priority:** P2 · **Size:** M · **Features:** 8

- [ ] System logs
- [ ] Metrics databases
- [ ] Log databases
- [ ] Service monitoring
- [ ] Server health monitoring
- [ ] Resource monitoring
- [ ] Performance monitoring
- [ ] Administrative diagnostics

### 17.6 Enterprise infrastructure integrations

**Priority:** P2 · **Size:** M · **Features:** 12

- [ ] AWS
- [ ] Microsoft Azure
- [ ] Google Cloud
- [ ] LDAP
- [ ] Active Directory
- [ ] OIDC
- [ ] OAuth 2.0
- [ ] Relational databases
- [ ] Data warehouses
- [ ] Data lakes
- [ ] Object storage
- [ ] External enterprise applications

## 18. Desktop, web and user interface

**Milestone:** Core analytics · **Area:** `client`

The same analysis should feel coherent on desktop and in the browser. Asteron shares the data and visualization model across clients, with authoring and presentation modes sized to each surface.

### 18.1 Desktop application

**Priority:** P0 · **Size:** M · **Features:** 8

- [ ] Windows desktop analyst experience
- [ ] Advanced analytical authoring
- [ ] Data preparation
- [ ] Visualization creation
- [ ] Statistical analysis
- [ ] Scripting and data functions
- [ ] Analysis configuration
- [ ] Extension support according to the installed version

### 18.2 Browser-based analytics

**Priority:** P1 · **Size:** M · **Features:** 8

- [ ] Open analyses in a browser
- [ ] View dashboards
- [ ] Interact with visualizations
- [ ] Apply filters
- [ ] Explore data
- [ ] Use browser-based analytical applications
- [ ] Access shared content
- [ ] Use supported authoring capabilities

### 18.3 Mobile and tablet

**Priority:** P2 · **Size:** S · **Features:** 6

- [ ] View analytical dashboards
- [ ] Interact with visualizations
- [ ] Monitor KPIs
- [ ] Access shared analytical content
- [ ] Use mobile-compatible dashboards
- [ ] Explore analytical information

### 18.4 User-interface customization

**Priority:** P1 · **Size:** M · **Features:** 10

- [ ] Custom dashboard layouts
- [ ] Custom text areas
- [ ] Custom control panels
- [ ] Interactive buttons
- [ ] Custom themes
- [ ] Custom color schemes
- [ ] Navigation controls
- [ ] Custom visual components
- [ ] Embedded content
- [ ] Guided analytical interfaces

## 19. Additional and specialized capabilities

**Milestone:** Advanced analytics · **Area:** `platform`

These capabilities are easy to overlook in a feature comparison but determine whether an analysis is expressive, trustworthy and reusable day to day.

### 19.1 Calculated expressions

**Priority:** P0 · **Size:** L · **Features:** 14

- [ ] Custom expressions
- [ ] Conditional calculations
- [ ] Mathematical expressions
- [ ] String expressions
- [ ] Date and time expressions
- [ ] Aggregation expressions
- [ ] Window calculations
- [ ] Over expressions
- [ ] Ranking calculations
- [ ] Cumulative calculations
- [ ] Calculated columns
- [ ] Dynamic expressions
- [ ] Expression-based filtering
- [ ] Expression-based coloring

### 19.2 Advanced analytical elements

**Priority:** P1 · **Size:** L · **Features:** 13

- [ ] Fitted lines
- [ ] Fitted curves
- [ ] Regression curves
- [ ] Reference lines
- [ ] Reference bands
- [ ] Reference markers
- [ ] Statistical annotations
- [ ] Confidence intervals
- [ ] Error bars
- [ ] Distribution overlays
- [ ] Statistical summaries
- [ ] Trend lines
- [ ] Multivariate analytical elements

### 19.3 Alerts and notifications

**Priority:** P2 · **Size:** S · **Features:** 6

- [ ] Actionable notifications through supported capabilities
- [ ] Analytical condition monitoring
- [ ] Threshold-based monitoring through configured workflows
- [ ] Operational alerts through integrations
- [ ] Automated notifications through connected systems
- [ ] Monitoring and alerting in applicable statistical services

### 19.4 Reusability

**Priority:** P1 · **Size:** M · **Features:** 9

- [ ] Reusable data connections
- [ ] Reusable data functions
- [ ] Reusable visualizations
- [ ] Reusable Mods
- [ ] Reusable dashboard templates
- [ ] Shared analytical applications
- [ ] Reusable scripts
- [ ] Reusable statistical models
- [ ] Centralized analytical content

### 19.5 Industry-specific solutions

**Priority:** P2 · **Size:** L · **Features:** 13

- [ ] Manufacturing
- [ ] Oil and gas
- [ ] Energy
- [ ] Chemicals
- [ ] Pharmaceuticals
- [ ] Life sciences
- [ ] Healthcare
- [ ] Logistics
- [ ] Transportation
- [ ] Supply chain management
- [ ] Financial services
- [ ] Retail
- [ ] Research and development

## Maintaining this inventory

1. Add or change features in `docs/features.json` (keep subsection IDs stable).
2. Run `npm run issues:render` and commit the regenerated Markdown.
3. Run `npm run issues:sync -- --apply` with an authenticated GitHub CLI to create missing issues.
4. Use `--refresh` to update generated issue bodies after renaming a subsection.
